'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
	executeCheckAccountBalance,
} = require('../dist/nodes/ReoonEmailVerifier/resources/account');
const { executeCreateBulkTask, executeGetBulkResult } = require('../dist/nodes/ReoonEmailVerifier/resources/bulkTask');
const { executeVerifySingleEmail } = require('../dist/nodes/ReoonEmailVerifier/resources/email');
const { redactDeep, redactSecrets } = require('../dist/nodes/ReoonEmailVerifier/shared/redact');
const {
	FAKE_API_KEY,
	createExecuteContext,
	createHttpError,
	createNetworkError,
	serializeEverything,
} = require('./helpers');

/**
 * Chave fictícia com formato parecido com o de uma chave real, para os testes de
 * vazamento. Nenhum valor real da Reoon existe neste repositório.
 */
const SECRET = 'sk-fake-1234567890abcdefFAKEKEY';

describe('redactSecrets', () => {
	test('remove a chave literal', () => {
		assert.equal(redactSecrets(`token=${SECRET} fim`, SECRET), 'token=[REDACTED] fim');
	});

	test('remove key= de query string mesmo sem conhecer a chave', () => {
		assert.equal(
			redactSecrets('https://emailverifier.reoon.com/api/v1/verify?email=a@b.com&key=abc123'),
			'https://emailverifier.reoon.com/api/v1/verify?email=a@b.com&key=[REDACTED]',
		);
	});

	test('remove "key" de JSON serializado', () => {
		assert.equal(
			redactSecrets('{"emails":["a@b.com"],"key":"abc123"}'),
			'{"emails":["a@b.com"],"key":"[REDACTED]"}',
		);
	});

	test('remove todas as ocorrencias da chave', () => {
		const text = `${SECRET} meio ${SECRET} fim ${SECRET}`;
		const output = redactSecrets(text, SECRET);
		assert.ok(!output.includes(SECRET));
	});
});

describe('redactDeep', () => {
	test('mascara qualquer propriedade chamada key em qualquer profundidade', () => {
		const output = redactDeep(
			{ a: { b: { key: SECRET, outro: `x ${SECRET} y` } }, lista: [{ Key: SECRET }] },
			SECRET,
		);

		const serialized = JSON.stringify(output);
		assert.ok(!serialized.includes(SECRET), 'a chave nao pode sobreviver a redacao profunda');
	});
});

/**
 * O teste central de segurança: para cada operação e cada modo de falha, nada
 * que o node produza — saída, erro normalizado, descrição ou stack — pode conter
 * a API Key.
 */
describe('A API Key nunca escapa do node', () => {
	const scenarios = [
		{
			name: 'Account: sucesso',
			run: (context) => executeCheckAccountBalance(context, SECRET),
			options: { response: { status: 'success', remaining_daily_credits: 10 } },
		},
		{
			name: 'Single: sucesso',
			run: (context) => executeVerifySingleEmail(context, SECRET, 0),
			options: {
				parameters: { email: 'a@b.com', mode: 'power' },
				response: { email: 'a@b.com', status: 'safe' },
			},
		},
		{
			name: 'Bulk create: sucesso',
			run: (context) => executeCreateBulkTask(context, SECRET),
			options: {
				parameters: { taskName: 'T', emailSource: 'manual', emailsManual: 'a@b.com' },
				response: { status: 'success', task_id: 1 },
			},
		},
		{
			name: 'Bulk result: sucesso',
			run: (context) => executeGetBulkResult(context, SECRET, 0),
			options: {
				parameters: { taskId: '1', bulkOutput: 'full' },
				response: { task_id: 1, status: 'completed', results: {} },
			},
		},
		{
			name: 'HTTP 400 com a chave ecoada no corpo do erro',
			run: (context) => executeVerifySingleEmail(context, SECRET, 0),
			options: {
				parameters: { email: 'a@b.com', mode: 'power' },
				httpError: createHttpError(400, {
					status: 'error',
					reason: `Invalid key ${SECRET} supplied`,
				}),
			},
		},
		{
			name: 'HTTP 401 com a chave ecoada na URL do erro',
			run: (context) => executeVerifySingleEmail(context, SECRET, 0),
			options: {
				parameters: { email: 'a@b.com', mode: 'power' },
				httpError: (() => {
					const error = createHttpError(401, 'Unauthorized');
					error.message = `Request failed for https://emailverifier.reoon.com/api/v1/verify?email=a@b.com&key=${SECRET}`;
					error.options = {
						url: `https://emailverifier.reoon.com/api/v1/verify?key=${SECRET}`,
						body: { key: SECRET },
					};
					return error;
				})(),
			},
		},
		{
			name: 'Falha de rede com a chave na mensagem',
			run: (context) => executeVerifySingleEmail(context, SECRET, 0),
			options: {
				parameters: { email: 'a@b.com', mode: 'power' },
				httpError: (() => {
					const error = createNetworkError('ECONNRESET');
					error.message = `socket hang up while calling /verify?key=${SECRET}`;
					return error;
				})(),
			},
		},
		{
			name: 'status=error com a chave no corpo',
			run: (context) => executeCheckAccountBalance(context, SECRET),
			options: {
				response: { status: 'error', reason: `Key ${SECRET} is disabled`, key: SECRET },
			},
		},
		{
			name: 'resposta nao-JSON com a chave ecoada',
			run: (context) => executeVerifySingleEmail(context, SECRET, 0),
			options: {
				parameters: { email: 'a@b.com', mode: 'power' },
				response: `<html>error for key=${SECRET}</html>`,
			},
		},
	];

	for (const scenario of scenarios) {
		test(`${scenario.name} — a chave nao aparece na saida nem no erro`, async () => {
			const { context } = createExecuteContext({ ...scenario.options, apiKey: SECRET });

			let output;
			let thrown;
			try {
				output = await scenario.run(context);
			} catch (error) {
				thrown = error;
			}

			const serialized = serializeEverything(output, thrown);
			assert.ok(
				!serialized.includes(SECRET),
				`a API key vazou em "${scenario.name}":\n${serialized.slice(0, 2000)}`,
			);
		});
	}
});

describe('A API Key so viaja para o host oficial', () => {
	test('todas as URLs apontam para emailverifier.reoon.com', async () => {
		const calls = [
			[
				(context) => executeCheckAccountBalance(context, SECRET),
				{ response: { status: 'success' } },
			],
			[
				(context) => executeVerifySingleEmail(context, SECRET, 0),
				{ parameters: { email: 'a@b.com', mode: 'power' }, response: { status: 'safe' } },
			],
			[
				(context) => executeCreateBulkTask(context, SECRET),
				{
					parameters: { taskName: '', emailSource: 'manual', emailsManual: 'a@b.com' },
					response: { status: 'success', task_id: 1 },
				},
			],
			[
				(context) => executeGetBulkResult(context, SECRET, 0),
				{ parameters: { taskId: '1', bulkOutput: 'full' }, response: { status: 'waiting' } },
			],
		];

		for (const [run, options] of calls) {
			const { context, capturedRequests } = createExecuteContext({ ...options, apiKey: SECRET });
			await run(context);

			for (const request of capturedRequests) {
				assert.ok(
					request.url.startsWith('https://emailverifier.reoon.com/api/v1/'),
					`URL fora do host oficial: ${request.url}`,
				);
			}
		}
	});
});

describe('Nenhuma credencial real no repositorio', () => {
	test('os testes usam apenas chaves ficticias', () => {
		assert.ok(FAKE_API_KEY.includes('test'));
		assert.ok(SECRET.includes('fake') || SECRET.includes('FAKE'));
	});
});
