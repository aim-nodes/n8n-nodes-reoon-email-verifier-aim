import type {
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

/**
 * A API Key fica apenas aqui. O node lê a credencial em tempo de execução e
 * injeta a chave na query string ou no corpo JSON conforme o endpoint exigir,
 * de modo que ela nunca precisa aparecer em um parâmetro de workflow.
 */
export class ReoonEmailVerifierApi implements ICredentialType {
	name = 'reoonEmailVerifierApi';

	displayName = 'Reoon Email Verifier API';

	icon: Icon = 'file:../icons/reoonEmailVerifier.svg';

	documentationUrl =
		'https://www.reoon.com/articles/api-documentation-of-reoon-email-verifier/';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Active API key generated in your Reoon Email Verifier account under API settings',
		},
	];

	/**
	 * O teste da credencial usa o endpoint mais barato da API (não consome
	 * créditos de verificação) e devolve o saldo da conta.
	 */
	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://emailverifier.reoon.com/api/v1',
			url: '/check-account-balance/',
			method: 'GET',
			qs: {
				key: '={{$credentials.apiKey}}',
			},
		},
	};
}
