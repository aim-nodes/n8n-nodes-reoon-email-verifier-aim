import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';

import { ACCOUNT_TIMEOUT_MS, ENDPOINTS } from '../shared/constants';
import { reoonApiRequest } from '../shared/transport';

/**
 * GET /check-account-balance/ — a API Key vai na query string.
 * Não consome créditos de verificação, por isso é a operação recomendada para
 * o primeiro teste após instalar o node.
 */
export async function executeCheckAccountBalance(
	context: IExecuteFunctions,
	apiKey: string,
): Promise<INodeExecutionData[]> {
	const response = await reoonApiRequest(context, apiKey, {
		method: 'GET',
		endpoint: ENDPOINTS.accountBalance,
		keyLocation: 'query',
		timeout: ACCOUNT_TIMEOUT_MS,
	});

	return [{ json: response, pairedItem: { item: 0 } }];
}
