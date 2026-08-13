'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
	ReoonEmailVerifier,
} = require('../dist/nodes/ReoonEmailVerifier/ReoonEmailVerifier.node');
const {
	ReoonEmailVerifierApi,
} = require('../dist/credentials/ReoonEmailVerifierApi.credentials');
const packageJson = require('../package.json');

const description = new ReoonEmailVerifier().description;

describe('Descricao do node', () => {
	test('o nome visual e "Reoon Email Verifier"', () => {
		assert.equal(description.displayName, 'Reoon Email Verifier');
		assert.equal(description.name, 'reoonEmailVerifier');
	});

	test('inputs e outputs usam a string literal "main"', () => {
		// Compatibilidade: o enum de runtime mudou de nome entre n8n-workflow 1.x e
		// 2.x, mas o valor serializado continua sendo 'main'.
		assert.deepEqual(description.inputs, ['main']);
		assert.deepEqual(description.outputs, ['main']);
	});

	test('exige a credencial reoonEmailVerifierApi', () => {
		assert.deepEqual(description.credentials, [
			{ name: 'reoonEmailVerifierApi', required: true },
		]);
	});

	test('expoe os tres recursos', () => {
		const resource = description.properties.find((property) => property.name === 'resource');
		assert.deepEqual(
			resource.options.map((option) => option.value).sort(),
			['account', 'bulkTask', 'email'],
		);
	});

	test('expoe as quatro operacoes', () => {
		const operations = description.properties
			.filter((property) => property.name === 'operation')
			.flatMap((property) => property.options.map((option) => option.value));

		assert.deepEqual(operations.sort(), ['checkBalance', 'create', 'get', 'verify']);
	});

	test('Verification Mode oferece Quick e Power, com Power como padrao', () => {
		const mode = description.properties.find((property) => property.name === 'mode');
		assert.deepEqual(mode.options.map((option) => option.value).sort(), ['power', 'quick']);
		assert.equal(mode.default, 'power');
	});

	test('Email Source oferece Manual List e Input Items', () => {
		const source = description.properties.find((property) => property.name === 'emailSource');
		assert.deepEqual(source.options.map((option) => option.value).sort(), ['items', 'manual']);
	});

	test('Email Field tem "email" como padrao', () => {
		const field = description.properties.find((property) => property.name === 'emailField');
		assert.equal(field.default, 'email');
	});

	test('Output Mode oferece Full Task Response e One Item per Email', () => {
		const output = description.properties.find((property) => property.name === 'bulkOutput');
		assert.deepEqual(output.options.map((option) => option.value).sort(), ['full', 'items']);
	});

	test('nao expoe nenhum parametro de API key ou base URL', () => {
		for (const property of description.properties) {
			const name = String(property.name).toLowerCase();
			assert.ok(!name.includes('apikey'), `parametro proibido: ${property.name}`);
			assert.ok(!name.includes('baseurl'), `parametro proibido: ${property.name}`);
			assert.ok(name !== 'key', `parametro proibido: ${property.name}`);
			assert.ok(!name.includes('url'), `parametro proibido: ${property.name}`);
		}
	});

	test('nao carrega nenhuma regra de negocio de classificacao', () => {
		const serialized = JSON.stringify(description).toLowerCase();
		for (const forbidden of ['aprovado', 'bloqueado', 'revisar', 'alinutri']) {
			assert.ok(!serialized.includes(forbidden), `termo proibido na descricao: ${forbidden}`);
		}
	});
});

describe('Credencial', () => {
	const credential = new ReoonEmailVerifierApi();

	test('tem o nome e o rotulo esperados', () => {
		assert.equal(credential.name, 'reoonEmailVerifierApi');
		assert.equal(credential.displayName, 'Reoon Email Verifier API');
	});

	test('o campo API Key e do tipo senha', () => {
		const apiKey = credential.properties.find((property) => property.name === 'apiKey');
		assert.equal(apiKey.type, 'string');
		assert.equal(apiKey.typeOptions.password, true);
		assert.equal(apiKey.default, '');
	});

	test('o teste da credencial aponta para o host oficial', () => {
		assert.equal(credential.test.request.baseURL, 'https://emailverifier.reoon.com/api/v1');
		assert.equal(credential.test.request.url, '/check-account-balance/');
		assert.equal(credential.test.request.qs.key, '={{$credentials.apiKey}}');
	});
});

describe('Metadados do pacote', () => {
	test('o nome tem o prefixo exigido pelo n8n', () => {
		assert.ok(packageJson.name.startsWith('n8n-nodes-'));
	});

	test('tem a keyword n8n-community-node-package', () => {
		assert.ok(packageJson.keywords.includes('n8n-community-node-package'));
	});

	test('a secao n8n aponta para arquivos que existem no dist', () => {
		const root = path.join(__dirname, '..');
		for (const file of [...packageJson.n8n.nodes, ...packageJson.n8n.credentials]) {
			assert.ok(fs.existsSync(path.join(root, file)), `arquivo ausente no dist: ${file}`);
		}
	});

	test('a licenca e MIT', () => {
		assert.equal(packageJson.license, 'MIT');
	});

	test('nao tem dependencias de runtime', () => {
		assert.equal(packageJson.dependencies, undefined);
	});

	test('o nome do pacote e a descricao nao citam a empresa usuaria', () => {
		const serialized = JSON.stringify(packageJson).toLowerCase();
		assert.ok(!serialized.includes('alinutri'));
	});
});
