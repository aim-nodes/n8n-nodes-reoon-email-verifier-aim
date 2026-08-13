'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');

const {
	collectEmailsFromItems,
	getValueByPath,
	normalizeEmailList,
	splitManualEmails,
} = require('../dist/nodes/ReoonEmailVerifier/shared/emails');

describe('splitManualEmails', () => {
	test('divide por quebra de linha', () => {
		assert.deepEqual(splitManualEmails('a@x.com\nb@x.com\nc@x.com'), [
			'a@x.com',
			'b@x.com',
			'c@x.com',
		]);
	});

	test('aceita virgula e ponto e virgula', () => {
		assert.deepEqual(splitManualEmails('a@x.com, b@x.com; c@x.com'), [
			'a@x.com',
			' b@x.com',
			' c@x.com',
		]);
	});

	test('devolve lista vazia para texto vazio', () => {
		assert.deepEqual(splitManualEmails(''), []);
	});
});

describe('normalizeEmailList', () => {
	test('aplica trim', () => {
		const result = normalizeEmailList(['  a@x.com  ', '\tb@x.com\n']);
		assert.deepEqual(result.emails, ['a@x.com', 'b@x.com']);
	});

	test('aplica lowercase', () => {
		const result = normalizeEmailList(['A@X.COM', 'MiXeD@Example.Com']);
		assert.deepEqual(result.emails, ['a@x.com', 'mixed@example.com']);
	});

	test('remove linhas vazias e espacos em branco', () => {
		const result = normalizeEmailList(['a@x.com', '', '   ', '\t', 'b@x.com']);
		assert.deepEqual(result.emails, ['a@x.com', 'b@x.com']);
		assert.equal(result.countInput, 2);
	});

	test('deduplica considerando caixa e espacos', () => {
		const result = normalizeEmailList(['a@x.com', ' A@X.com ', 'a@x.COM', 'b@x.com']);
		assert.deepEqual(result.emails, ['a@x.com', 'b@x.com']);
		assert.equal(result.countInput, 4);
		assert.equal(result.countDuplicates, 2);
	});

	test('preserva a ordem da primeira ocorrencia', () => {
		const result = normalizeEmailList(['c@x.com', 'a@x.com', 'c@x.com', 'b@x.com']);
		assert.deepEqual(result.emails, ['c@x.com', 'a@x.com', 'b@x.com']);
	});

	test('nao reescreve o endereco alem de trim e lowercase', () => {
		const result = normalizeEmailList(['First.Last+tag@Example.com']);
		assert.deepEqual(result.emails, ['first.last+tag@example.com']);
	});

	test('ignora valores que nao sao string', () => {
		const result = normalizeEmailList(['a@x.com', null, undefined, 42, {}, []]);
		assert.deepEqual(result.emails, ['a@x.com']);
	});
});

describe('getValueByPath', () => {
	test('le campo simples', () => {
		assert.equal(getValueByPath({ email: 'a@x.com' }, 'email'), 'a@x.com');
	});

	test('le campo aninhado com notacao de ponto', () => {
		assert.equal(getValueByPath({ contact: { email: 'a@x.com' } }, 'contact.email'), 'a@x.com');
	});

	test('devolve undefined para caminho inexistente', () => {
		assert.equal(getValueByPath({ a: 1 }, 'b.c.d'), undefined);
		assert.equal(getValueByPath(null, 'a'), undefined);
		assert.equal(getValueByPath({ a: 1 }, ''), undefined);
	});
});

describe('collectEmailsFromItems', () => {
	test('coleta o campo de todos os itens', () => {
		const items = [
			{ json: { email: 'a@empresa.com' } },
			{ json: { email: 'b@empresa.com' } },
			{ json: { email: 'c@empresa.com' } },
		];
		assert.deepEqual(collectEmailsFromItems(items, 'email'), [
			'a@empresa.com',
			'b@empresa.com',
			'c@empresa.com',
		]);
	});

	test('pula itens sem o campo', () => {
		const items = [{ json: { email: 'a@x.com' } }, { json: { outro: 'x' } }, { json: {} }];
		assert.deepEqual(collectEmailsFromItems(items, 'email'), ['a@x.com']);
	});

	test('aceita campo aninhado', () => {
		const items = [{ json: { contact: { email: 'a@x.com' } } }];
		assert.deepEqual(collectEmailsFromItems(items, 'contact.email'), ['a@x.com']);
	});

	test('ignora objetos e nulos, mas converte escalares', () => {
		const items = [{ json: { email: { a: 1 } } }, { json: { email: null } }, { json: { email: 5 } }];
		assert.deepEqual(collectEmailsFromItems(items, 'email'), ['5']);
	});
});
