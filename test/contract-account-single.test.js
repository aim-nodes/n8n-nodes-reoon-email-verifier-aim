'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
	executeCheckAccountBalance,
} = require('../dist/nodes/ReoonEmailVerifier/resources/account');
const { executeVerifySingleEmail } = require('../dist/nodes/ReoonEmailVerifier/resources/email');
const { FAKE_API_KEY, createExecuteContext } = require('./helpers');

describe('Account: Check Account Balance', () => {
	test('envia a key como query parameter, nunca no corpo', async () => {
		const { context, capturedRequests } = createExecuteContext({
			response: {
				api_status: 'active',
				remaining_daily_credits: 150,
				remaining_instant_credits: 5000,
				status: 'success',
			},
		});

		const result = await executeCheckAccountBalance(context, FAKE_API_KEY);

		assert.equal(capturedRequests.length, 1);
		const request = capturedRequests[0];

		assert.equal(request.method, 'GET');
		assert.equal(
			request.url,
			'https://emailverifier.reoon.com/api/v1/check-account-balance/',
		);
		assert.equal(request.qs.key, FAKE_API_KEY);
		assert.equal(request.body, undefined);

		assert.equal(result[0].json.status, 'success');
		assert.equal(result[0].json.remaining_instant_credits, 5000);
	});
});

describe('Email: Verify Single Email', () => {
	test('Quick envia email, key e mode=quick na query', async () => {
		const { context, capturedRequests } = createExecuteContext({
			parameters: { email: 'user@example.com', mode: 'quick', requestTimeout: 30000 },
			response: { email: 'user@example.com', status: 'valid', verification_mode: 'quick' },
		});

		const result = await executeVerifySingleEmail(context, FAKE_API_KEY, 0);
		const request = capturedRequests[0];

		assert.equal(request.method, 'GET');
		assert.equal(request.url, 'https://emailverifier.reoon.com/api/v1/verify');
		assert.equal(request.qs.email, 'user@example.com');
		assert.equal(request.qs.key, FAKE_API_KEY);
		assert.equal(request.qs.mode, 'quick');
		assert.equal(request.timeout, 30000);

		assert.equal(result[0].json.status, 'valid');
	});

	test('Power envia mode=power na query', async () => {
		const { context, capturedRequests } = createExecuteContext({
			parameters: { email: 'user@example.com', mode: 'power' },
			response: { email: 'user@example.com', status: 'safe', overall_score: 100 },
		});

		await executeVerifySingleEmail(context, FAKE_API_KEY, 0);

		assert.equal(capturedRequests[0].qs.mode, 'power');
		assert.equal(capturedRequests[0].qs.key, FAKE_API_KEY);
	});

	test('aplica trim no endereco antes de enviar', async () => {
		const { context, capturedRequests } = createExecuteContext({
			parameters: { email: '  user@example.com  ', mode: 'power' },
			response: { status: 'safe' },
		});

		await executeVerifySingleEmail(context, FAKE_API_KEY, 0);
		assert.equal(capturedRequests[0].qs.email, 'user@example.com');
	});

	test('rejeita email vazio sem chamar a API', async () => {
		const { context, capturedRequests } = createExecuteContext({
			parameters: { email: '   ', mode: 'power' },
		});

		await assert.rejects(() => executeVerifySingleEmail(context, FAKE_API_KEY, 0), {
			message: /Email parameter is empty/,
		});
		assert.equal(capturedRequests.length, 0);
	});

	test('usa o timeout padrao quando o parametro e invalido', async () => {
		const { context, capturedRequests } = createExecuteContext({
			parameters: { email: 'a@b.com', mode: 'power', requestTimeout: 'nao-numerico' },
			response: { status: 'safe' },
		});

		await executeVerifySingleEmail(context, FAKE_API_KEY, 0);
		assert.equal(capturedRequests[0].timeout, 120000);
	});

	test('preserva todos os campos devolvidos pela Reoon', async () => {
		const powerResponse = {
			email: 'user@example.com',
			status: 'safe',
			overall_score: 100,
			username: 'user',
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

		const { context } = createExecuteContext({
			parameters: { email: 'user@example.com', mode: 'power' },
			response: powerResponse,
		});

		const result = await executeVerifySingleEmail(context, FAKE_API_KEY, 0);
		assert.deepEqual(result[0].json, powerResponse);
	});
});
