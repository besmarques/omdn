import { useState } from 'react';
import { Outlet } from 'react-router';

import { BackofficeI18nProvider } from '../../i18n/BackofficeI18n';
import AdminBar from './AdminBar';
import {
	AdminEditorDrawerProvider,
} from './AdminEditorDrawer';
import AdminSidebar from './AdminSidebar';

function hasAnyPermission(account, permissions) {
	return permissions.some((permission) =>
		account.permissions.includes(permission),
	);
}

export default function AdminLayout({ account }) {
	const [sidebarCollapsed, setSidebarCollapsed] =
		useState(false);

	const canCreatePosts =
		account.permissions.includes('posts.create');

	const canManagePosts = hasAnyPermission(account, [
		'posts.edit_own',
		'posts.edit_all',
		'posts.review_all',
	]);

	return (
		<BackofficeI18nProvider
			locale={account.backofficeLocale}
		>
			<AdminEditorDrawerProvider
				sidebarCollapsed={sidebarCollapsed}
			>
				<div className="min-h-screen bg-muted/30">
					<AdminBar account={account} />

					<div
						className={`grid min-h-[calc(100vh-2.5rem)] transition-[grid-template-columns] duration-200 ${
							sidebarCollapsed
								? 'md:grid-cols-[4.5rem_minmax(0,1fr)]'
								: 'md:grid-cols-[13rem_minmax(0,1fr)]'
						}`}
					>
						<AdminSidebar
							account={account}
							canCreatePosts={canCreatePosts}
							canManagePosts={canManagePosts}
							collapsed={sidebarCollapsed}
							onCollapsedChange={
								setSidebarCollapsed
							}
						/>

						<div className="min-w-0">
							<Outlet />
						</div>
					</div>
				</div>
			</AdminEditorDrawerProvider>
		</BackofficeI18nProvider>
	);
}

