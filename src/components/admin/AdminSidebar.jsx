import { useEffect } from 'react';
import {
	ChevronLeft,
	ChevronRight,
	CircleUserRound,
	FilePlus,
	FolderTree,
	Image,
	Languages,
	LayoutDashboard,
	LockKeyhole,
	Tags,
	UserCog,
	Users,
} from 'lucide-react';
import { Link } from 'react-router';

import { enabledAdminPostTypes } from '#post-types/adminRegistry.js';
import { getPostTypeLabel } from '#shared/postTypes.js';
import { useBackofficeI18n } from '../../i18n/BackofficeI18n';

const storageKey = 'omdn.adminSidebarCollapsed';

function SidebarLink({ collapsed, icon: Icon, label, to }) {
	return (
		<Link
			className={`flex min-h-9 items-center rounded-md px-2 hover:bg-muted ${collapsed ? 'justify-center' : 'gap-2'}`}
			title={collapsed ? label : undefined}
			to={to}
		>
			<Icon aria-hidden="true" className="size-4 shrink-0" />
			<span className={collapsed ? 'sr-only' : ''}>{label}</span>
		</Link>
	);
}

function SidebarGroup({ children, collapsed, label }) {
	return (
		<section className="mt-2 grid gap-1">
			{!collapsed && <h2 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</h2>}
			<div className={collapsed ? 'grid gap-1' : 'ml-3 grid gap-1'}>{children}</div>
		</section>
	);
}

function PostTypeLinks({ account, canCreatePosts, collapsed, definition, locale }) {
	const { admin, manifest } = definition;
	const base = `/admin/${manifest.adminSegment}`;
	return (
		<section>
			{!collapsed && <h3 className="font-medium">{getPostTypeLabel(manifest, locale, 'plural')}</h3>}
			<div className={collapsed ? 'grid gap-1' : 'ml-3 grid gap-1'}>
				<SidebarLink collapsed={collapsed} icon={admin.icon} label={getPostTypeLabel(manifest, locale, 'all')} to={base} />
				{canCreatePosts && (
					<SidebarLink collapsed={collapsed} icon={FilePlus} label={getPostTypeLabel(manifest, locale, 'add')} to={`${base}/new`} />
				)}
				{account.permissions.includes('posts.edit_all') && (
					<>
						<SidebarLink
							collapsed={collapsed}
							icon={FolderTree}
							label={getPostTypeLabel(manifest, locale, 'categories')}
							to={`${base}/categories`}
						/>
						<SidebarLink
							collapsed={collapsed}
							icon={Tags}
							label={getPostTypeLabel(manifest, locale, 'tags')}
							to={`${base}/tags`}
						/>
					</>
				)}
			</div>
		</section>
	);
}

export default function AdminSidebar({ account, canCreatePosts, canManagePosts, collapsed, onCollapsedChange }) {
	const { locale, t } = useBackofficeI18n();
	const canManageMediaSettings = account.permissions.includes('settings.manage');
	const canManageUsers = account.permissions.includes('users.manage');
	const canManageRoles = account.permissions.includes('roles.manage');
	const canOpenSettings = canManageMediaSettings || canManageUsers || canManageRoles;

	useEffect(() => {
		const savedValue = globalThis.localStorage?.getItem(storageKey);
		if (savedValue !== null) onCollapsedChange(savedValue === 'true');
	}, [onCollapsedChange]);

	function toggleSidebar() {
		const nextValue = !collapsed;
		onCollapsedChange(nextValue);
		globalThis.localStorage?.setItem(storageKey, String(nextValue));
	}

	return (
		<aside className="border-r bg-background p-4 md:sticky md:top-10 md:h-[calc(100vh-2.5rem)] md:self-start md:overflow-y-auto md:overscroll-y-contain">
			<nav aria-label="Dashboard navigation" className="grid gap-2">
				<SidebarLink collapsed={collapsed} icon={LayoutDashboard} label={t('admin.dashboard')} to="/admin" />

				{canManagePosts && (
					<div className={collapsed ? 'grid gap-1' : 'ml-3 mt-2 grid gap-3'}>
						{enabledAdminPostTypes.map((definition) => (
							<PostTypeLinks
								account={account}
								canCreatePosts={canCreatePosts}
								collapsed={collapsed}
								definition={definition}
								key={definition.manifest.id}
								locale={locale}
							/>
						))}
					</div>
				)}

				{canManagePosts && <SidebarLink collapsed={collapsed} icon={Image} label={t('admin.mediaLibrary')} to="/admin/media" />}

				<SidebarGroup collapsed={collapsed} label={t('admin.profile')}>
					<SidebarLink collapsed={collapsed} icon={CircleUserRound} label={t('admin.profile')} to="/admin/profile" />
					<SidebarLink collapsed={collapsed} icon={LockKeyhole} label={t('admin.accountSecurity')} to="/admin/profile/security" />
				</SidebarGroup>

				{canOpenSettings && (
					<SidebarGroup collapsed={collapsed} label={t('admin.settings')}>
						{canManageMediaSettings && (
							<SidebarLink collapsed={collapsed} icon={Languages} label={t('admin.languages')} to="/admin/settings/languages" />
						)}
						{canManageMediaSettings && (
							<SidebarLink collapsed={collapsed} icon={Image} label={t('admin.mediaSettings')} to="/admin/settings/media" />
						)}
						{canManageUsers && <SidebarLink collapsed={collapsed} icon={Users} label={t('admin.users')} to="/admin/settings/users" />}
						{canManageRoles && <SidebarLink collapsed={collapsed} icon={UserCog} label={t('admin.roles')} to="/admin/settings/roles" />}
					</SidebarGroup>
				)}

				<button
					aria-expanded={!collapsed}
					className={`mt-4 flex min-h-9 items-center rounded-md px-2 hover:bg-muted ${collapsed ? 'justify-center' : 'gap-2'}`}
					title={collapsed ? t('admin.expandMenu') : undefined}
					type="button"
					onClick={toggleSidebar}
				>
					{collapsed ? <ChevronRight aria-hidden="true" className="size-4 shrink-0" /> : <ChevronLeft aria-hidden="true" className="size-4 shrink-0" />}
					<span className={collapsed ? 'sr-only' : ''}>{t('admin.collapseMenu')}</span>
				</button>
			</nav>
		</aside>
	);
}
