import { useEffect } from 'react';
import {
	BookOpen,
	ChevronLeft,
	ChevronRight,
	CircleUserRound,
	FilePlus,
	Files,
	FolderTree,
	Image,
	LayoutDashboard,
	Languages,
	LockKeyhole,
	Tags,
	UserCog,
	Users,
} from 'lucide-react';
import { Link } from 'react-router';

import { useBackofficeTranslation } from '../../i18n/BackofficeI18n';

const storageKey = 'omdn.adminSidebarCollapsed';

function SidebarLink({
	collapsed,
	icon: Icon,
	label,
	to,
}) {
	return (
		<Link
			className={`flex min-h-9 items-center rounded-md px-2 hover:bg-muted ${
				collapsed
					? 'justify-center'
					: 'gap-2'
			}`}
			title={collapsed ? label : undefined}
			to={to}
		>
			<Icon
				aria-hidden="true"
				className="size-4 shrink-0"
			/>

			<span className={collapsed ? 'sr-only' : ''}>
				{label}
			</span>
		</Link>
	);
}

function SidebarGroup({
	children,
	collapsed,
	label,
}) {
	return (
		<section className="mt-2 grid gap-1">
			{!collapsed && (
				<h2 className="px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
					{label}
				</h2>
			)}

			<div
				className={
					collapsed
						? 'grid gap-1'
						: 'ml-3 grid gap-1'
				}
			>
				{children}
			</div>
		</section>
	);
}

export default function AdminSidebar({
	account,
	canCreatePosts,
	canManagePosts,
	collapsed,
	onCollapsedChange,
}) {
	const t = useBackofficeTranslation();

	const canManageMediaSettings =
		account.permissions.includes('settings.manage');

	const canManageUsers =
		account.permissions.includes('users.manage');

	const canManageRoles =
		account.permissions.includes('roles.manage');

	const canOpenSettings =
		canManageMediaSettings ||
		canManageUsers ||
		canManageRoles;

	useEffect(() => {
		const savedValue =
			globalThis.localStorage?.getItem(storageKey);

		if (savedValue !== null) {
			onCollapsedChange(savedValue === 'true');
		}
	}, [onCollapsedChange]);

	function toggleSidebar() {
		const nextValue = !collapsed;

		onCollapsedChange(nextValue);

		globalThis.localStorage?.setItem(
			storageKey,
			String(nextValue),
		);
	}

	return (
		<aside className="border-r bg-background p-4 md:sticky md:top-10 md:h-[calc(100vh-2.5rem)] md:self-start md:overflow-y-auto md:overscroll-y-contain">
			<nav
				aria-label="Dashboard navigation"
				className="grid gap-2"
			>
				<SidebarLink
					collapsed={collapsed}
					icon={LayoutDashboard}
					label={t('admin.dashboard')}
					to="/admin"
				/>

				{canManagePosts && (
					<div
						className={
							collapsed
								? 'grid gap-1'
								: 'ml-3 mt-2 grid gap-3'
						}
					>
						<section>
							{!collapsed && (
								<h3 className="font-medium">
									{t('admin.recipes')}
								</h3>
							)}

							<div
								className={
									collapsed
										? 'grid gap-1'
										: 'ml-3 grid gap-1'
								}
							>
								<SidebarLink
									collapsed={collapsed}
									icon={BookOpen}
									label={t(
										'admin.recipes.all',
									)}
									to="/admin/recipes"
								/>

								{canCreatePosts && (
									<SidebarLink
										collapsed={collapsed}
										icon={FilePlus}
										label={t(
											'admin.recipes.add',
										)}
										to="/admin/recipes/new"
									/>
								)}

								{account.permissions.includes(
									'posts.edit_all',
								) && (
									<>
										<SidebarLink
											collapsed={collapsed}
											icon={FolderTree}
											label={t(
												'admin.recipes.categories',
											)}
											to="/admin/recipe/categories"
										/>

										<SidebarLink
											collapsed={collapsed}
											icon={Tags}
											label={t(
												'admin.recipes.tags',
											)}
											to="/admin/recipe/tags"
										/>
									</>
								)}
							</div>
						</section>

						<section>
							{!collapsed && (
								<h3 className="font-medium">
									{t('admin.articles')}
								</h3>
							)}

							<div
								className={
									collapsed
										? 'grid gap-1'
										: 'ml-3 grid gap-1'
								}
							>
								<SidebarLink
									collapsed={collapsed}
									icon={Files}
									label={t(
										'admin.articles.all',
									)}
									to="/admin/articles"
								/>

								{canCreatePosts && (
									<SidebarLink
										collapsed={collapsed}
										icon={FilePlus}
										label={t(
											'admin.articles.add',
										)}
										to="/admin/articles/new"
									/>
								)}

								{account.permissions.includes(
									'posts.edit_all',
								) && (
									<>
										<SidebarLink
											collapsed={collapsed}
											icon={FolderTree}
											label={t(
												'admin.articles.categories',
											)}
											to="/admin/article/categories"
										/>

										<SidebarLink
											collapsed={collapsed}
											icon={Tags}
											label={t(
												'admin.articles.tags',
											)}
											to="/admin/article/tags"
										/>
									</>
								)}
							</div>
						</section>
					</div>
				)}

				{canManagePosts && (
					<SidebarLink
						collapsed={collapsed}
						icon={Image}
						label={t('admin.mediaLibrary')}
						to="/admin/media"
					/>
				)}

				<SidebarGroup
					collapsed={collapsed}
					label={t('admin.profile')}
				>
					<SidebarLink
						collapsed={collapsed}
						icon={CircleUserRound}
						label={t('admin.profile')}
						to="/admin/profile"
					/>

					<SidebarLink
						collapsed={collapsed}
						icon={LockKeyhole}
						label={t(
							'admin.accountSecurity',
						)}
						to="/admin/profile/security"
					/>
				</SidebarGroup>

				{canOpenSettings && (
					<SidebarGroup
						collapsed={collapsed}
						label={t('admin.settings')}
					>
						{canManageMediaSettings && (
							<SidebarLink
								collapsed={collapsed}
								icon={Languages}
								label={t('admin.languages')}
								to="/admin/settings/languages"
							/>
						)}

						{canManageMediaSettings && (
							<SidebarLink
								collapsed={collapsed}
								icon={Image}
								label={t(
									'admin.mediaSettings',
								)}
								to="/admin/settings/media"
							/>
						)}

						{canManageUsers && (
							<SidebarLink
								collapsed={collapsed}
								icon={Users}
								label={t('admin.users')}
								to="/admin/settings/users"
							/>
						)}

						{canManageRoles && (
							<SidebarLink
								collapsed={collapsed}
								icon={UserCog}
								label={t('admin.roles')}
								to="/admin/settings/roles"
							/>
						)}
					</SidebarGroup>
				)}

				<button
					aria-expanded={!collapsed}
					className={`mt-4 flex min-h-9 items-center rounded-md px-2 hover:bg-muted ${
						collapsed
							? 'justify-center'
							: 'gap-2'
					}`}
					title={
						collapsed
							? t('admin.expandMenu')
							: undefined
					}
					type="button"
					onClick={toggleSidebar}
				>
					{collapsed ? (
						<ChevronRight
							aria-hidden="true"
							className="size-4 shrink-0"
						/>
					) : (
						<ChevronLeft
							aria-hidden="true"
							className="size-4 shrink-0"
						/>
					)}

					<span
						className={
							collapsed ? 'sr-only' : ''
						}
					>
						{t('admin.collapseMenu')}
					</span>
				</button>
			</nav>
		</aside>
	);
}
