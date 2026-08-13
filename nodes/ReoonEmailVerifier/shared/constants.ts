/**
 * Host oficial da API. É fixo de propósito: a API Key do usuário nunca pode ser
 * enviada para um host arbitrário definido em um workflow.
 */
export const REOON_HOST = 'emailverifier.reoon.com';

export const API_BASE_URL = `https://${REOON_HOST}/api/v1`;

export const ENDPOINTS = {
	verify: '/verify',
	createBulkTask: '/create-bulk-verification-task/',
	getBulkResult: '/get-result-bulk-verification-task/',
	accountBalance: '/check-account-balance/',
} as const;

/** Limite documentado pela Reoon para uma única tarefa em lote. */
export const MAX_BULK_EMAILS = 50000;

/** Limite documentado pela Reoon para o campo `name` da tarefa em lote. */
export const MAX_TASK_NAME_LENGTH = 25;

export const DEFAULT_TIMEOUT_MS = 120000;
export const BULK_TIMEOUT_MS = 120000;
export const ACCOUNT_TIMEOUT_MS = 30000;
