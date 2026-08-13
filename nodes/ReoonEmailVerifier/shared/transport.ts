import type { IDataObject, IExecuteFunctions, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

import { API_BASE_URL, ENDPOINTS } from './constants';
import { redactDeep, redactSecrets } from './redact';

type EndpointPath = (typeof ENDPOINTS)[keyof typeof ENDPOINTS];

export interface ReoonRequestOptions {
	method: 'GET' | 'POST';
	endpoint: EndpointPath;
	/** Query string, sem a API Key — ela é injetada aqui. */
	qs?: IDataObject;
	/** Corpo JSON, sem a API Key — ela é injetada aqui. */
	body?: IDataObject;
	/** Onde a Reoon espera a chave neste endpoint. */
	keyLocation: 'query' | 'body';
	timeout: number;
	itemIndex?: number;
}

const NETWORK_ERROR_HINTS: Record<string, string> = {
	ENOTFOUND: `Could not resolve ${API_BASE_URL}. Check the DNS configuration of the n8n host.`,
	EAI_AGAIN: `Temporary DNS failure while resolving ${API_BASE_URL}. Check the DNS configuration of the n8n host.`,
	ECONNREFUSED: 'The Reoon API refused the connection. Check outbound network access from n8n.',
	ECONNRESET: 'The connection to the Reoon API was reset before a response arrived.',
	ETIMEDOUT: 'The request to the Reoon API timed out. Increase the timeout or retry later.',
	ESOCKETTIMEDOUT: 'The request to the Reoon API timed out. Increase the timeout or retry later.',
	CERT_HAS_EXPIRED: 'TLS certificate validation failed while contacting the Reoon API.',
};

const HTTP_STATUS_HINTS: Record<number, string> = {
	400: 'The Reoon API rejected the request as invalid. Check the parameters reported below.',
	401: 'The Reoon API rejected the API key. Check the credential in n8n.',
	403: 'The Reoon API key is not allowed to perform this operation, or the plan does not include it.',
	404: 'The Reoon endpoint or task was not found. Check the Task ID when using Get Bulk Result.',
	429: 'The Reoon API rate limit was reached. Slow down the workflow or retry later.',
};

function extractHttpCode(error: unknown): number | undefined {
	const candidate = error as {
		statusCode?: unknown;
		status?: unknown;
		httpCode?: unknown;
		response?: { status?: unknown; statusCode?: unknown };
	};

	const values = [
		candidate?.statusCode,
		candidate?.status,
		candidate?.httpCode,
		candidate?.response?.status,
		candidate?.response?.statusCode,
	];

	for (const value of values) {
		const numeric = Number(value);
		if (Number.isInteger(numeric) && numeric >= 100 && numeric <= 599) return numeric;
	}

	return undefined;
}

function extractNetworkCode(error: unknown): string | undefined {
	const candidate = error as { code?: unknown; cause?: { code?: unknown } };
	if (typeof candidate?.code === 'string') return candidate.code;
	if (typeof candidate?.cause?.code === 'string') return candidate.cause.code;
	return undefined;
}

function extractApiReason(error: unknown, apiKey: string): string | undefined {
	const candidate = error as {
		response?: { body?: unknown; data?: unknown };
		body?: unknown;
		error?: unknown;
	};

	for (const payload of [
		candidate?.response?.body,
		candidate?.response?.data,
		candidate?.body,
		candidate?.error,
	]) {
		if (payload && typeof payload === 'object') {
			const object = payload as Record<string, unknown>;
			for (const field of ['reason', 'message', 'error', 'detail']) {
				const value = object[field];
				if (typeof value === 'string' && value.trim()) {
					return redactSecrets(value.trim(), apiKey).slice(0, 500);
				}
			}
		}

		if (typeof payload === 'string' && payload.trim()) {
			return redactSecrets(payload.trim(), apiKey).slice(0, 500);
		}
	}

	return undefined;
}

/**
 * Converte qualquer falha em um NodeApiError já higienizado.
 *
 * O erro original nunca é repassado ao NodeApiError: bibliotecas HTTP costumam
 * anexar a URL completa (com `?key=...`) e as opções da requisição (com o corpo
 * JSON contendo a chave) ao objeto de erro. Aqui somente texto já redigido é
 * propagado adiante.
 */
export function toSanitizedApiError(
	context: IExecuteFunctions,
	error: unknown,
	apiKey: string,
	itemIndex?: number,
): NodeApiError {
	const httpCode = extractHttpCode(error);
	const networkCode = extractNetworkCode(error);
	const apiReason = extractApiReason(error, apiKey);

	const rawMessage =
		typeof (error as { message?: unknown })?.message === 'string'
			? redactSecrets((error as { message: string }).message, apiKey).slice(0, 500)
			: undefined;

	let message: string;
	let description: string | undefined;

	if (httpCode !== undefined) {
		message = `Reoon API returned HTTP ${httpCode}`;
		description = apiReason ?? HTTP_STATUS_HINTS[httpCode];
		if (httpCode >= 500 && description === undefined) {
			description = 'The Reoon API failed on its side. Retry later.';
		}
	} else if (networkCode !== undefined) {
		message = `Could not reach the Reoon API (${networkCode})`;
		// O NodeApiError troca `message` por um texto padronizado do n8n quando
		// reconhece o código de rede, mas mantém `description` intacta. O código
		// fica aqui para não se perder no diagnóstico.
		const hint = NETWORK_ERROR_HINTS[networkCode] ?? rawMessage;
		description = hint ? `${networkCode}: ${hint}` : networkCode;
	} else {
		message = apiReason ?? rawMessage ?? 'The Reoon API request failed';
	}

	const sanitizedResponse: JsonObject = { message };
	if (httpCode !== undefined) sanitizedResponse.httpCode = String(httpCode);
	if (description) sanitizedResponse.description = description;

	return new NodeApiError(context.getNode(), sanitizedResponse, {
		message,
		description,
		httpCode: httpCode === undefined ? undefined : String(httpCode),
		itemIndex,
	});
}

/**
 * Único ponto de saída HTTP do node. A base URL é constante e a API Key é
 * injetada aqui, no lugar exigido por cada endpoint — nunca vem de um parâmetro
 * do workflow.
 */
export async function reoonApiRequest(
	context: IExecuteFunctions,
	apiKey: string,
	options: ReoonRequestOptions,
): Promise<IDataObject> {
	const { method, endpoint, qs = {}, body = {}, keyLocation, timeout, itemIndex } = options;

	const requestOptions = {
		method,
		url: `${API_BASE_URL}${endpoint}`,
		qs: keyLocation === 'query' ? { ...qs, key: apiKey } : qs,
		json: true as const,
		timeout,
		...(method === 'POST'
			? { body: keyLocation === 'body' ? { ...body, key: apiKey } : body }
			: {}),
	};

	let response: unknown;
	try {
		response = await context.helpers.httpRequest(requestOptions);
	} catch (error) {
		throw toSanitizedApiError(context, error, apiKey, itemIndex);
	}

	// Com `json: true` uma resposta não-JSON chega como string crua.
	if (typeof response === 'string') {
		throw new NodeOperationError(
			context.getNode(),
			'The Reoon API returned a response that is not valid JSON',
			{
				itemIndex,
				description: redactSecrets(response, apiKey).slice(0, 300),
			},
		);
	}

	if (!response || typeof response !== 'object' || Array.isArray(response)) {
		throw new NodeOperationError(
			context.getNode(),
			'The Reoon API returned an unexpected response shape',
			{ itemIndex },
		);
	}

	const data = response as IDataObject;

	// A Reoon pode devolver HTTP 200 com status de erro no corpo.
	if (data.status === 'error') {
		const reason =
			typeof data.reason === 'string' && data.reason.trim()
				? redactSecrets(data.reason.trim(), apiKey)
				: 'The Reoon API returned status "error"';

		throw new NodeApiError(
			context.getNode(),
			redactDeep(data, apiKey) as JsonObject,
			{ message: 'The Reoon API returned status "error"', description: reason, itemIndex },
		);
	}

	return data;
}
