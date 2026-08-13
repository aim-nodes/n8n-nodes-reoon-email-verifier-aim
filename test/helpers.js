'use strict';

/**
 * Chave fictícia usada em todos os testes. Nenhuma credencial real da Reoon
 * entra neste repositório, e nenhum teste faz chamada de rede: `httpRequest` é
 * sempre substituído por um duplo de teste.
 */
const FAKE_API_KEY = 'test-key-0000-not-a-real-reoon-key';

/**
 * Constrói um duplo de `IExecuteFunctions` com o mínimo que o node usa.
 *
 * `capturedRequests` guarda as opções exatas passadas a `httpRequest`, que é o
 * que os testes de contrato inspecionam para provar onde a chave viaja.
 */
function createExecuteContext(options = {}) {
	const {
		items = [{ json: {} }],
		parameters = {},
		response = {},
		responses = null,
		httpError = null,
		continueOnFail = false,
		apiKey = FAKE_API_KEY,
	} = options;

	const capturedRequests = [];
	let responseIndex = 0;

	const node = { name: 'Reoon Email Verifier', type: 'reoonEmailVerifier', typeVersion: 1 };

	return {
		capturedRequests,
		node,
		context: {
			getNode: () => node,
			getInputData: () => items,
			continueOnFail: () => continueOnFail,
			getCredentials: async () => ({ apiKey }),
			getNodeParameter(name, itemIndex, fallback) {
				if (typeof parameters[name] === 'function') return parameters[name](itemIndex);
				if (Object.prototype.hasOwnProperty.call(parameters, name)) return parameters[name];
				return fallback;
			},
			helpers: {
				async httpRequest(requestOptions) {
					capturedRequests.push(requestOptions);
					if (httpError) throw httpError;
					if (responses) {
						const next = responses[Math.min(responseIndex, responses.length - 1)];
						responseIndex += 1;
						return typeof next === 'function' ? next() : next;
					}
					return response;
				},
			},
		},
	};
}

/** Erro no formato que os helpers HTTP do n8n produzem para respostas de erro. */
function createHttpError(statusCode, body) {
	const error = new Error(`Request failed with status code ${statusCode}`);
	error.statusCode = statusCode;
	error.response = { status: statusCode, body };
	return error;
}

/** Erro no formato de falha de rede/DNS do Node. */
function createNetworkError(code) {
	const error = new Error(`${code}: request failed`);
	error.code = code;
	return error;
}

/** Serializa tudo que o node produziu, para varrer atrás de vazamento da chave. */
function serializeEverything(...values) {
	return values
		.map((value) => {
			if (value instanceof Error) {
				return JSON.stringify({
					message: value.message,
					description: value.description,
					stack: value.stack,
					context: value.context,
					cause: value.cause,
					httpCode: value.httpCode,
				});
			}
			try {
				return JSON.stringify(value);
			} catch {
				return String(value);
			}
		})
		.join('\n');
}

module.exports = {
	FAKE_API_KEY,
	createExecuteContext,
	createHttpError,
	createNetworkError,
	serializeEverything,
};
