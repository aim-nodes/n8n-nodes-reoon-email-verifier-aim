import type { IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { DEFAULT_TIMEOUT_MS, ENDPOINTS } from '../shared/constants';
import { reoonApiRequest } from '../shared/transport';

/**
 * GET /verify?email=...&key=...&mode=quick|power
 *
 * Executa uma requisição por item de entrada, que é a semântica normal de um
 * node de transformação no n8n.
 */
export async function executeVerifySingleEmail(
	context: IExecuteFunctions,
	apiKey: string,
	itemIndex: number,
): Promise<INodeExecutionData[]> {
	const email = String(context.getNodeParameter('email', itemIndex, '')).trim();
	const mode = context.getNodeParameter('mode', itemIndex, 'power') as 'quick' | 'power';
	const timeout = Number(
		context.getNodeParameter('requestTimeout', itemIndex, DEFAULT_TIMEOUT_MS),
	);

	if (!email) {
		throw new NodeOperationError(context.getNode(), 'The Email parameter is empty', {
			itemIndex,
			description: 'Provide an email address to verify, for example name@example.com.',
		});
	}

	const response = await reoonApiRequest(context, apiKey, {
		method: 'GET',
		endpoint: ENDPOINTS.verify,
		qs: { email, mode },
		keyLocation: 'query',
		timeout: Number.isFinite(timeout) && timeout > 0 ? timeout : DEFAULT_TIMEOUT_MS,
		itemIndex,
	});

	return [{ json: response, pairedItem: { item: itemIndex } }];
}
