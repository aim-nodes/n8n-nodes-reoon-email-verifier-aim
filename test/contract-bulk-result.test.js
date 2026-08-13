'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { executeGetBulkResult } = require('../dist/nodes/ReoonEmailVerifier/resources/bulkTask');
const { FAKE_API_KEY, createExecuteContext } = require('./helpers');

function resultContext(response, outputMode = 'full', taskId = '12345') {
	return createExecuteContext({
		parameters: { taskId, bulkOutput: outputMode },
		response,
	});
}

describe('Bulk: Get Bulk Result — contrato da query', () => {
	test('envia key e task_id na query string', async () => {
		const { context, capturedRequests } = resultContext({ status: 'waiting', task_id: 12345 });

		await executeGetBulkResult(context, FAKE_API_KEY, 0);
		const request = capturedRequests[0];

		assert.equal(request.method, 'GET');
		assert.equal(
			request.url,
			'https://emailverifier.reoon.com/api/v1/get-result-bulk-verification-task/',
		);
		assert.equal(request.qs.key, FAKE_API_KEY);
		assert.equal(request.qs.task_id, '12345');
	});

	test('usa task_id com underscore e NAO task-id com hifen', async () => {
		const { context, capturedRequests } = resultContext({ status: 'waiting' });

		await executeGetBulkResult(context, FAKE_API_KEY, 0);
		const queryKeys = Object.keys(capturedRequests[0].qs);

		assert.ok(queryKeys.includes('task_id'), 'a query precisa conter task_id');
		assert.ok(
			!queryKeys.includes('task-id'),
			'a query nao pode conter task-id: o contrato formal da Reoon usa underscore',
		);
	});

	test('aplica trim no Task ID', async () => {
		const { context, capturedRequests } = resultContext({ status: 'waiting' }, 'full', '  777  ');

		await executeGetBulkResult(context, FAKE_API_KEY, 0);
		assert.equal(capturedRequests[0].qs.task_id, '777');
	});

	test('rejeita Task ID vazio sem chamar a API', async () => {
		const { context, capturedRequests } = resultContext({ status: 'waiting' }, 'full', '   ');

		await assert.rejects(() => executeGetBulkResult(context, FAKE_API_KEY, 0), {
			message: /Task ID parameter is empty/,
		});
		assert.equal(capturedRequests.length, 0);
	});
});

describe('Bulk: Get Bulk Result — estados da tarefa', () => {
	for (const status of ['waiting', 'running']) {
		test(`devolve o estado "${status}" sem fazer polling`, async () => {
			const { context, capturedRequests } = resultContext({
				task_id: 12345,
				status,
				count_total: 10,
				count_checked: status === 'running' ? 4 : 0,
				progress_percentage: status === 'running' ? 40 : 0,
			});

			const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);

			assert.equal(capturedRequests.length, 1, 'uma requisicao apenas: o polling e do workflow');
			assert.equal(result.length, 1);
			assert.equal(result[0].json.status, status);
		});
	}

	for (const status of ['file_not_found', 'file_loading_error']) {
		test(`devolve o estado "${status}" como dado, sem lancar erro`, async () => {
			const { context } = resultContext({ task_id: 12345, status });

			const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);
			assert.equal(result[0].json.status, status);
		});
	}

	test('estado "error" vira um erro do node', async () => {
		const { context } = resultContext({
			task_id: 12345,
			status: 'error',
			reason: 'Task processing failed',
		});

		await assert.rejects(() => executeGetBulkResult(context, FAKE_API_KEY, 0), {
			message: /status "error"/,
		});
	});

	test('estado inesperado e devolvido sem quebrar', async () => {
		const { context } = resultContext({ task_id: 12345, status: 'algum_estado_novo_da_reoon' });

		const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);
		assert.equal(result[0].json.status, 'algum_estado_novo_da_reoon');
	});

	test('estado "waiting" com Output Mode = items devolve a resposta completa', async () => {
		const { context } = resultContext({ task_id: 12345, status: 'waiting' }, 'items');

		const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);
		assert.equal(result.length, 1);
		assert.equal(result[0].json.status, 'waiting');
	});
});

const RESULTS_AS_OBJECT = {
	task_id: 12345,
	name: 'Lote',
	status: 'completed',
	count_total: 2,
	count_checked: 2,
	progress_percentage: 100,
	results: {
		'email1@example.com': { status: 'safe', overall_score: 100, is_safe_to_send: true },
		'email2@example.com': { status: 'invalid', overall_score: 0, is_safe_to_send: false },
	},
};

const RESULTS_AS_ARRAY = {
	task_id: 12345,
	name: 'Lote',
	status: 'completed',
	count_total: 2,
	count_checked: 2,
	progress_percentage: 100,
	results: [
		{ email: 'email1@example.com', status: 'safe', overall_score: 100 },
		{ email: 'email2@example.com', status: 'invalid', overall_score: 0 },
	],
};

describe('Bulk: Get Bulk Result — Full Task Response', () => {
	test('devolve a resposta intacta quando results e objeto', async () => {
		const { context } = resultContext(RESULTS_AS_OBJECT, 'full');

		const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);
		assert.equal(result.length, 1);
		assert.deepEqual(result[0].json, RESULTS_AS_OBJECT);
	});

	test('devolve a resposta intacta quando results e array', async () => {
		const { context } = resultContext(RESULTS_AS_ARRAY, 'full');

		const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);
		assert.deepEqual(result[0].json, RESULTS_AS_ARRAY);
	});
});

describe('Bulk: Get Bulk Result — One Item per Email', () => {
	test('results como OBJETO indexado por e-mail vira um item por e-mail', async () => {
		const { context } = resultContext(RESULTS_AS_OBJECT, 'items');

		const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);

		assert.equal(result.length, 2);
		assert.equal(result[0].json.email, 'email1@example.com');
		assert.equal(result[0].json.status, 'safe');
		assert.equal(result[0].json.overall_score, 100);
		assert.equal(result[1].json.email, 'email2@example.com');
		assert.equal(result[1].json.status, 'invalid');
	});

	test('results como ARRAY vira um item por e-mail', async () => {
		const { context } = resultContext(RESULTS_AS_ARRAY, 'items');

		const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);

		assert.equal(result.length, 2);
		assert.equal(result[0].json.email, 'email1@example.com');
		assert.equal(result[0].json.status, 'safe');
		assert.equal(result[1].json.email, 'email2@example.com');
	});

	test('a chave do objeto vira o campo email quando o resultado nao tem email', async () => {
		const { context } = resultContext(
			{
				task_id: 1,
				status: 'completed',
				results: { 'sem-campo-email@example.com': { status: 'safe' } },
			},
			'items',
		);

		const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);
		assert.equal(result[0].json.email, 'sem-campo-email@example.com');
	});

	test('o campo email interno tem prioridade sobre a chave do objeto', async () => {
		const { context } = resultContext(
			{
				task_id: 1,
				status: 'completed',
				results: { 'chave@example.com': { email: 'interno@example.com', status: 'safe' } },
			},
			'items',
		);

		const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);
		assert.equal(result[0].json.email, 'interno@example.com');
	});

	test('nenhum campo devolvido pela Reoon e perdido', async () => {
		const fullEntry = {
			status: 'safe',
			overall_score: 100,
			username: 'email1',
			domain: 'example.com',
			is_safe_to_send: true,
			is_valid_syntax: true,
			is_disposable: false,
			is_role_account: false,
			can_connect_smtp: true,
			has_inbox_full: false,
			is_catch_all: false,
			is_deliverable: true,
			is_disabled: false,
			is_spamtrap: false,
			is_free_email: false,
			mx_accepts_mail: true,
			mx_records: ['mx1.example.com'],
			verification_mode: 'power',
		};

		const { context } = resultContext(
			{ task_id: 1, status: 'completed', results: { 'email1@example.com': fullEntry } },
			'items',
		);

		const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);
		for (const [field, value] of Object.entries(fullEntry)) {
			assert.deepEqual(result[0].json[field], value, `campo "${field}" foi perdido`);
		}
	});

	test('cada item carrega os metadados da tarefa', async () => {
		const { context } = resultContext(RESULTS_AS_OBJECT, 'items');

		const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);
		assert.deepEqual(result[0].json._reoon_task, {
			task_id: 12345,
			name: 'Lote',
			status: 'completed',
			count_total: 2,
			count_checked: 2,
			progress_percentage: 100,
		});
	});

	test('completed sem results devolve a resposta completa', async () => {
		const { context } = resultContext({ task_id: 1, status: 'completed' }, 'items');

		const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);
		assert.equal(result.length, 1);
		assert.equal(result[0].json.status, 'completed');
	});

	test('completed com results vazio devolve a resposta completa', async () => {
		const { context } = resultContext({ task_id: 1, status: 'completed', results: {} }, 'items');

		const result = await executeGetBulkResult(context, FAKE_API_KEY, 0);
		assert.equal(result.length, 1);
		assert.equal(result[0].json.status, 'completed');
	});
});
