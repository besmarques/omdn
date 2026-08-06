export default function createGetCurrentAccountService() {
	return function getCurrentAccount(auth) {
		return {
			backofficeLocale:
				auth.backofficeLocale ?? 'en',
			permissions: auth.permissions,
			roles: auth.roles,
			user: auth.user,
		};
	};
}
