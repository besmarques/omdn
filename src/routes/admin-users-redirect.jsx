import { redirect } from 'react-router';

export function loader() {
	throw redirect('/admin/settings/users');
}

export default function AdminUsersRedirect() {
	return null;
}
