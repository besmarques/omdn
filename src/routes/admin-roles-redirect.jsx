import { redirect } from 'react-router';

export function loader() {
	throw redirect('/admin/settings/roles');
}

export default function AdminRolesRedirect() {
	return null;
}
