import { redirect } from 'react-router';

export function loader() {
	throw redirect('/admin/profile/security');
}

export default function AdminSecurityRedirect() {
	return null;
}
