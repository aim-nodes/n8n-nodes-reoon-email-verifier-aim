import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	NodeConnectionType,
} from 'n8n-workflow';
import { NodeOperationError } from 'n8n-workflow';

import { nodeProperties } from './descriptions';
import { executeCheckAccountBalance } from './resources/account';
import { executeCreateBulkTask, executeGetBulkResult } from './resources/bulkTask';
import { executeVerifySingleEmail } from './resources/email';
import { redactSecrets } from './shared/redact';

export class ReoonEmailVerifier implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Reoon Email Verifier',
		name: 'reoonEmailVerifier',
		icon: 'file:../../icons/reoonEmailVerifier.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Verify email addresses with the Reoon Email Verifier API',
		defaults: { name: 'Reoon Email Verifier' },
		usableAsTool: true,
		// A string literal é intencional. O enum de runtime mudou de nome entre
		// versões do n8n (`NodeConnectionType` virou `NodeConnectionTypes` em
		// n8n-workflow 2.x), e o dist publicado é carregado pelo n8n do usuário,
		// não por esta versão de desenvolvimento. O valor serializado é 'main' em
		// todas elas, então a string funciona em 1.x e 2.x; o símbolo importado
		// quebraria em uma das duas.
		inputs: ['main' as NodeConnectionType],
		outputs: ['main' as NodeConnectionType],
		credentials: [{ name: 'reoonEmailVerifierApi', required: true }],
		properties: nodeProperties,
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;

		const credentials = await this.getCredentials('reoonEmailVerifierApi');
		const apiKey = String(credentials?.apiKey ?? '').trim();

		if (!apiKey) {
			throw new NodeOperationError(this.getNode(), 'The Reoon API key is empty', {
				description: 'Open the credential "Reoon Email Verifier API" and fill in the API Key.',
			});
		}

		// Create Bulk Task agrega todos os itens em uma única tarefa, então roda
		// uma vez por execução em vez de uma vez por item.
		if (resource === 'bulkTask' && operation === 'create') {
			try {
				return [await executeCreateBulkTask(this, apiKey)];
			} catch (error) {
				if (this.continueOnFail()) {
					return [[{ json: { error: safeMessage(error, apiKey) }, pairedItem: { item: 0 } }]];
				}
				throw error;
			}
		}

		if (resource === 'account' && operation === 'checkBalance') {
			try {
				return [await executeCheckAccountBalance(this, apiKey)];
			} catch (error) {
				if (this.continueOnFail()) {
					return [[{ json: { error: safeMessage(error, apiKey) }, pairedItem: { item: 0 } }]];
				}
				throw error;
			}
		}

		const returnData: INodeExecutionData[] = [];
		// Get Bulk Result costuma ser usado sem itens de entrada (após um Wait),
		// por isso a execução precisa acontecer ao menos uma vez.
		const iterations = Math.max(items.length, 1);

		for (let itemIndex = 0; itemIndex < iterations; itemIndex++) {
			try {
				if (resource === 'email' && operation === 'verify') {
					returnData.push(...(await executeVerifySingleEmail(this, apiKey, itemIndex)));
				} else if (resource === 'bulkTask' && operation === 'get') {
					returnData.push(...(await executeGetBulkResult(this, apiKey, itemIndex)));
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`The operation "${operation}" is not supported for the resource "${resource}"`,
						{ itemIndex },
					);
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { ...(items[itemIndex]?.json ?? {}), error: safeMessage(error, apiKey) },
						pairedItem: { item: itemIndex },
					});
					continue;
				}
				throw error;
			}
		}

		return [returnData];
	}
}

/**
 * Mensagem de erro para o modo "Continue On Fail". Passa pela redação porque
 * esse texto vai direto para a saída do node, que o usuário pode inspecionar,
 * exportar ou registrar em log.
 */
function safeMessage(error: unknown, apiKey: string): string {
	const message = (error as { message?: unknown })?.message;
	if (typeof message === 'string' && message.trim()) {
		return redactSecrets(message.trim(), apiKey);
	}
	return 'The Reoon API request failed';
}
