'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const { executeCreateBulkTask } = require('../dist/nodes/ReoonEmailVerifier/resources/bulkTask');
const { FAKE_API_KEY, createExecuteContext } = require('./helpers');

const SUCCESS_RESPONSE = {
	status: 'success',
	task_id: 12345,
	count_submitted: 3,
	count_duplicates_removed: 0,
	count_rejected_emails: 0,
	count_processing: 3,
};

function manualContext(emailsText, overrides = {}) {
	const { parameters: parameterOverrides, ...rest } = overrides;

	return createExecuteContext({
		items: [{ json: {} }],
		response: SUCCESS_RESPONSE,
		...rest,
		parameters: {
			taskName: 'Task Name',
			emailSource: 'manual',
			emailsManual: emailsText,
			...(parameterOverrides ?? {}),
		},
	});
}

describe('Bulk: Create Bulk Task — a key vai no BODY (regressao critica)', () => {
	test('o corpo JSON contem name, emails e key', async () => {
		const { context, capturedRequests } = manualContext('a@x.com\nb@x.com\nc@x.com');

		await executeCreateBulkTask(context, FAKE_API_KEY);
		const request = capturedRequests[0];

		assert.equal(request.method, 'POST');
		assert.equal(
			request.url,
			'https://emailverifier.reoon.com/api/v1/create-bulk-verification-task/',
		);

		// O contrato exato exigido pela Reoon.
		assert.deepEqual(request.body, {
			emails: ['a@x.com', 'b@x.com', 'c@x.com'],
			name: 'Task Name',
			key: FAKE_API_KEY,
		});

		// Os tres campos, verificados explicitamente e um a um.
		assert.ok(
			Object.prototype.hasOwnProperty.call(request.body, 'key'),
			'a propriedade "key" precisa existir no corpo da requisicao',
		);
		assert.equal(request.body.key, FAKE_API_KEY);
		assert.ok(Object.prototype.hasOwnProperty.call(request.body, 'emails'));
		assert.ok(Array.isArray(request.body.emails));
		assert.ok(Object.prototype.hasOwnProperty.call(request.body, 'name'));
	});

	test('a key NAO viaja na query string deste endpoint', async () => {
		const { context, capturedRequests } = manualContext('a@x.com');

		await executeCreateBulkTask(context, FAKE_API_KEY);
		const request = capturedRequests[0];

		const queryString = JSON.stringify(request.qs ?? {});
		assert.ok(
			!queryString.includes(FAKE_API_KEY),
			'a API key nao pode aparecer na query string do create-bulk-verification-task',
		);
		assert.equal((request.qs ?? {}).key, undefined);
	});

	test('a key esta presente mesmo sem Task Name', async () => {
		const { context, capturedRequests } = manualContext('a@x.com', {
			parameters: { taskName: '' },
		});

		await executeCreateBulkTask(context, FAKE_API_KEY);

		assert.equal(capturedRequests[0].body.key, FAKE_API_KEY);
		assert.equal(
			capturedRequests[0].body.name,
			undefined,
			'name vazio deve ser omitido, nao enviado como string vazia',
		);
	});
});

describe('Bulk: Create Bulk Task — Manual List', () => {
	test('separa por linha, faz trim e ignora vazios', async () => {
		const { context, capturedRequests } = manualContext(
			'  a@x.com  \n\n   \nb@x.com\n\tc@x.com\t\n',
		);

		await executeCreateBulkTask(context, FAKE_API_KEY);
		assert.deepEqual(capturedRequests[0].body.emails, ['a@x.com', 'b@x.com', 'c@x.com']);
	});

	test('normaliza para lowercase', async () => {
		const { context, capturedRequests } = manualContext('A@X.COM\nMiXeD@Example.Com');

		await executeCreateBulkTask(context, FAKE_API_KEY);
		assert.deepEqual(capturedRequests[0].body.emails, ['a@x.com', 'mixed@example.com']);
	});

	test('deduplica localmente', async () => {
		const { context, capturedRequests } = manualContext('a@x.com\nA@X.com\n a@x.com \nb@x.com');

		await executeCreateBulkTask(context, FAKE_API_KEY);
		assert.deepEqual(capturedRequests[0].body.emails, ['a@x.com', 'b@x.com']);
	});
});

describe('Bulk: Create Bulk Task — Input Items', () => {
	test('coleta o e-mail de todos os itens recebidos, sem o usuario escrever codigo', async () => {
		const { context, capturedRequests } = createExecuteContext({
			items: [
				{ json: { email: 'a@empresa.com' } },
				{ json: { email: 'b@empresa.com' } },
				{ json: { email: 'c@empresa.com' } },
			],
			parameters: { taskName: 'Lote', emailSource: 'items', emailField: 'email' },
			response: SUCCESS_RESPONSE,
		});

		await executeCreateBulkTask(context, FAKE_API_KEY);

		assert.deepEqual(capturedRequests[0].body.emails, [
			'a@empresa.com',
			'b@empresa.com',
			'c@empresa.com',
		]);
		assert.equal(capturedRequests[0].body.key, FAKE_API_KEY);
	});

	test('aplica trim, lowercase e dedup tambem nos itens', async () => {
		const { context, capturedRequests } = createExecuteContext({
			items: [
				{ json: { email: ' A@Empresa.com ' } },
				{ json: { email: 'a@empresa.COM' } },
				{ json: { email: 'b@empresa.com' } },
				{ json: { email: '  ' } },
				{ json: {} },
			],
			parameters: { taskName: 'Lote', emailSource: 'items', emailField: 'email' },
			response: SUCCESS_RESPONSE,
		});

		await executeCreateBulkTask(context, FAKE_API_KEY);
		assert.deepEqual(capturedRequests[0].body.emails, ['a@empresa.com', 'b@empresa.com']);
	});

	test('respeita um Email Field customizado com notacao de ponto', async () => {
		const { context, capturedRequests } = createExecuteContext({
			items: [{ json: { contact: { mail: 'a@x.com' } } }],
			parameters: { taskName: '', emailSource: 'items', emailField: 'contact.mail' },
			response: SUCCESS_RESPONSE,
		});

		await executeCreateBulkTask(context, FAKE_API_KEY);
		assert.deepEqual(capturedRequests[0].body.emails, ['a@x.com']);
	});

	test('gera uma unica tarefa para todos os itens', async () => {
		const { context, capturedRequests } = createExecuteContext({
			items: [{ json: { email: 'a@x.com' } }, { json: { email: 'b@x.com' } }],
			parameters: { taskName: '', emailSource: 'items', emailField: 'email' },
			response: SUCCESS_RESPONSE,
		});

		const result = await executeCreateBulkTask(context, FAKE_API_KEY);

		assert.equal(capturedRequests.length, 1, 'deve haver exatamente uma chamada HTTP');
		assert.equal(result.length, 1, 'deve haver exatamente um item de saida');
	});
});

describe('Bulk: Create Bulk Task — validacoes', () => {
	test('rejeita Task Name com mais de 25 caracteres antes de chamar a API', async () => {
		const { context, capturedRequests } = manualContext('a@x.com', {
			parameters: { taskName: 'x'.repeat(26) },
		});

		await assert.rejects(() => executeCreateBulkTask(context, FAKE_API_KEY), {
			message: /26 characters but the Reoon API allows at most 25/,
		});
		assert.equal(capturedRequests.length, 0, 'nao pode haver chamada HTTP');
	});

	test('aceita Task Name com exatamente 25 caracteres', async () => {
		const { context, capturedRequests } = manualContext('a@x.com', {
			parameters: { taskName: 'y'.repeat(25) },
		});

		await executeCreateBulkTask(context, FAKE_API_KEY);
		assert.equal(capturedRequests[0].body.name, 'y'.repeat(25));
	});

	test('rejeita zero e-mails sem chamar a API', async () => {
		const { context, capturedRequests } = manualContext('   \n\n  \n');

		await assert.rejects(() => executeCreateBulkTask(context, FAKE_API_KEY), {
			message: /No email addresses were found/,
		});
		assert.equal(capturedRequests.length, 0);
	});

	test('rejeita Input Items sem nenhum e-mail valido', async () => {
		const { context, capturedRequests } = createExecuteContext({
			items: [{ json: { nome: 'sem email' } }, { json: {} }],
			parameters: { taskName: '', emailSource: 'items', emailField: 'email' },
		});

		await assert.rejects(() => executeCreateBulkTask(context, FAKE_API_KEY), {
			message: /No email addresses were found/,
		});
		assert.equal(capturedRequests.length, 0);
	});

	test('rejeita mais de 50.000 e-mails unicos sem chamar a API', async () => {
		const tooMany = Array.from({ length: 50001 }, (_, i) => `user${i}@example.com`).join('\n');
		const { context, capturedRequests } = manualContext(tooMany);

		await assert.rejects(() => executeCreateBulkTask(context, FAKE_API_KEY), {
			message: /50001 unique emails but the Reoon API allows at most 50000/,
		});
		assert.equal(capturedRequests.length, 0);
	});

	test('aceita exatamente 50.000 e-mails unicos', async () => {
		const exactly = Array.from({ length: 50000 }, (_, i) => `user${i}@example.com`).join('\n');
		const { context, capturedRequests } = manualContext(exactly);

		await executeCreateBulkTask(context, FAKE_API_KEY);
		assert.equal(capturedRequests[0].body.emails.length, 50000);
	});

	test('duplicatas nao contam para o limite de 50.000', async () => {
		const unique = Array.from({ length: 30000 }, (_, i) => `user${i}@example.com`);
		const withDuplicates = [...unique, ...unique].join('\n');
		const { context, capturedRequests } = manualContext(withDuplicates);

		await executeCreateBulkTask(context, FAKE_API_KEY);
		assert.equal(capturedRequests[0].body.emails.length, 30000);
	});
});

describe('Bulk: Create Bulk Task — resposta', () => {
	test('acrescenta count_input, count_unique e count_sent a resposta oficial', async () => {
		const { context } = manualContext('a@x.com\nA@X.com\nb@x.com\nc@x.com');

		const result = await executeCreateBulkTask(context, FAKE_API_KEY);
		const json = result[0].json;

		assert.equal(json.count_input, 4);
		assert.equal(json.count_unique, 3);
		assert.equal(json.count_sent, 3);

		// Nenhum campo oficial pode ser perdido ou sobrescrito.
		assert.equal(json.status, 'success');
		assert.equal(json.task_id, 12345);
		assert.equal(json.count_submitted, 3);
		assert.equal(json.count_duplicates_removed, 0);
		assert.equal(json.count_rejected_emails, 0);
		assert.equal(json.count_processing, 3);
	});

	test('falha quando a resposta nao traz task_id', async () => {
		const { context } = manualContext('a@x.com', {
			response: { status: 'success', count_submitted: 1 },
		});

		await assert.rejects(() => executeCreateBulkTask(context, FAKE_API_KEY), {
			message: /did not return a task_id/,
		});
	});

	test('falha quando task_id vem vazio', async () => {
		const { context } = manualContext('a@x.com', {
			response: { status: 'success', task_id: '   ' },
		});

		await assert.rejects(() => executeCreateBulkTask(context, FAKE_API_KEY), {
			message: /did not return a task_id/,
		});
	});

	test('falha quando status nao e success', async () => {
		const { context } = manualContext('a@x.com', {
			response: { status: 'failed', task_id: 1 },
		});

		await assert.rejects(() => executeCreateBulkTask(context, FAKE_API_KEY), {
			message: /reported status "failed"/,
		});
	});

	test('aceita task_id numerico igual a zero', async () => {
		const { context } = manualContext('a@x.com', {
			response: { status: 'success', task_id: 0 },
		});

		const result = await executeCreateBulkTask(context, FAKE_API_KEY);
		assert.equal(result[0].json.task_id, 0);
	});
});
