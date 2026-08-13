'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
	executeCheckAccountBalance,
} = require('../dist/nodes/ReoonEmailVerifier/resources/account');
const { executeVerifySingleEmail } = require('../dist/nodes/ReoonEmailVerifier/resources/email');
const { FAKE_API_KEY, createExecuteContext, createHttpError, createNetworkError } = require('./helpers');

function contextWithError(error) {
	return createExecuteContext({
		parameters: { email: 'a@b.com', mode: 'power' },
		httpError: error,
	});
}

describe('Erros HTTP', () => {
	const cases = [
		[400, /HTTP 400/],
		[401, /HTTP 401/],
		[403, /HTTP 403/],
		[404, /HTTP 404/],
		[429, /HTTP 429/],
		[500, /HTTP 500/],
		[502, /HTTP 502/],
		[503, /HTTP 503/],
	];

	for (const [status, pattern] of cases) {
		test(`HTTP ${status} vira um erro com o codigo visivel`, async () => {
			const { context } = contextWithError(createHttpError(status, { reason: 'algo deu errado' }));

			await assert.rejects(() => executeVerifySingleEmail(context, FAKE_API_KEY, 0), pattern);
		});
	}

	test('a razao devolvida pela API e preservada na descricao', async () => {
		const { context } = contextWithError(
			createHttpError(400, { status: 'error', reason: 'API key not provided.' }),
		);

		try {
			await executeVerifySingleEmail(context, FAKE_API_KEY, 0);
			assert.fail('deveria ter lancado');
		} catch (error) {
			assert.match(error.description ?? '', /API key not provided/);
		}
	});

	test('HTTP 401 traz orientacao sobre a credencial', async () => {
		const { context } = contextWithError(createHttpError(401, {}));

		try {
			await executeVerifySingleEmail(context, FAKE_API_KEY, 0);
			assert.fail('deveria ter lancado');
		} catch (error) {
			assert.match(error.description ?? '', /API key/i);
		}
	});

	test('HTTP 429 traz orientacao sobre rate limit', async () => {
		const { context } = contextWithError(createHttpError(429, {}));

		try {
			await executeVerifySingleEmail(context, FAKE_API_KEY, 0);
			assert.fail('deveria ter lancado');
		} catch (error) {
			assert.match(error.description ?? '', /rate limit/i);
		}
	});
});

describe('Erros de rede', () => {
	const cases = [
		['ENOTFOUND', /ENOTFOUND/],
		['EAI_AGAIN', /EAI_AGAIN/],
		['ECONNREFUSED', /ECONNREFUSED/],
		['ECONNRESET', /ECONNRESET/],
		['ETIMEDOUT', /ETIMEDOUT/],
	];

	// O NodeApiError substitui a mensagem por um texto padronizado do n8n quando
	// reconhece o codigo de rede — comportamento nativo desejado. O codigo
	// original sobrevive na description, que e onde os testes o procuram.
	for (const [code, pattern] of cases) {
		test(`${code} vira erro legivel com o codigo preservado`, async () => {
			const { context } = contextWithError(createNetworkError(code));

			try {
				await executeVerifySingleEmail(context, FAKE_API_KEY, 0);
				assert.fail('deveria ter lancado');
			} catch (error) {
				assert.equal(error.constructor.name, 'NodeApiError');
				assert.ok(error.message.length > 0, 'a mensagem nao pode ser vazia');
				assert.match(error.description ?? '', pattern);
			}
		});
	}

	test('DNS falho explica o problema', async () => {
		const { context } = contextWithError(createNetworkError('ENOTFOUND'));

		try {
			await executeVerifySingleEmail(context, FAKE_API_KEY, 0);
			assert.fail('deveria ter lancado');
		} catch (error) {
			assert.match(error.description ?? '', /DNS/i);
		}
	});
});

describe('Respostas malformadas', () => {
	test('resposta que nao e JSON vira erro claro', async () => {
		const { context } = createExecuteContext({
			parameters: { email: 'a@b.com', mode: 'power' },
			response: '<html>502 Bad Gateway</html>',
		});

		await assert.rejects(() => executeVerifySingleEmail(context, FAKE_API_KEY, 0), {
			message: /not valid JSON/,
		});
	});

	test('resposta em formato inesperado vira erro claro', async () => {
		const { context } = createExecuteContext({
			parameters: { email: 'a@b.com', mode: 'power' },
			response: [1, 2, 3],
		});

		await assert.rejects(() => executeVerifySingleEmail(context, FAKE_API_KEY, 0), {
			message: /unexpected response shape/,
		});
	});

	test('status=error com HTTP 200 vira erro', async () => {
		const { context } = createExecuteContext({
			response: { status: 'error', reason: 'Invalid API key.' },
		});

		await assert.rejects(() => executeCheckAccountBalance(context, FAKE_API_KEY), {
			message: /status "error"/,
		});
	});

	test('status=error sem reason ainda vira erro', async () => {
		const { context } = createExecuteContext({ response: { status: 'error' } });

		await assert.rejects(() => executeCheckAccountBalance(context, FAKE_API_KEY), {
			message: /status "error"/,
		});
	});
});
