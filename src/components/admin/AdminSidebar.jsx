import { useEffect, useState } from 'react';
import {
	BookOpen,
	ChevronLeft,
	ChevronRight,
	FilePlus,
	Files,
	FolderTree,
	Image,
	LayoutDashboard,
	LockKeyhole,
	Settings,
	Tags,
	UserCog,
	Users,
} from 'lucide-react';
import { Link } from 'react-router';

const storageKey = 'omdn.adminSidebarCollapsed';

function SidebarLink({
	collapsed,
	icon: Icon,
	label,
	reloadDocument = false,
	to,
}) {
	return (
		<Link
			className={`flex min-h-9 items-center rounded-md px-2 hover:bg-muted ${
				collapsed
					? 'justify-center'
					: 'gap-2'
			}`}
			reloadDocument={reloadDocument}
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

export default function AdminSidebar({
	account,
	canCreatePosts,
	canManagePosts,
	collapsed,
	onCollapsedChange,
}) {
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
		<aside className="overflow-hidden border-r bg-background p-4">
			<nav
				aria-label="Dashboard navigation"
				className="grid gap-2"
			>
				<SidebarLink
					collapsed={collapsed}
					icon={LayoutDashboard}
					label="Dashboard"
					to="/admin"
				/>

				{canManagePosts && (
					<section>
						{!collapsed && (
							<h2 className="font-semibold">
								Content
							</h2>
						)}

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
										Recipes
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
										label="All recipes"
										to="/admin/recipes"
									/>

									{canCreatePosts && (
										<SidebarLink
											collapsed={collapsed}
											icon={FilePlus}
											label="Add recipe"
											reloadDocument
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
												label="Recipe categories"
												to="/admin/recipe/categories"
											/>

											<SidebarLink
												collapsed={collapsed}
												icon={Tags}
												label="Recipe tags"
												to="/admin/recipe/tags"
											/>
										</>
									)}
								</div>
							</section>

							<section>
								{!collapsed && (
									<h3 className="font-medium">
										Articles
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
										label="All articles"
										to="/admin/articles"
									/>

									{canCreatePosts && (
										<SidebarLink
											collapsed={collapsed}
											icon={FilePlus}
											label="Add article"
											reloadDocument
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
												label="Article categories"
												to="/admin/article/categories"
											/>

											<SidebarLink
												collapsed={collapsed}
												icon={Tags}
												label="Article tags"
												to="/admin/article/tags"
											/>
										</>
									)}
								</div>
							</section>
						</div>
					</section>
				)}

				{canManagePosts && (
					<SidebarLink
						collapsed={collapsed}
						icon={Image}
						label="Media Library"
						to="/admin/media"
					/>
				)}

				{account.permissions.includes(
					'users.manage',
				) && (
					<SidebarLink
						collapsed={collapsed}
						icon={Users}
						label="Users"
						to="/admin/users"
					/>
				)}

				{account.permissions.includes(
					'roles.manage',
				) && (
					<SidebarLink
						collapsed={collapsed}
						icon={UserCog}
						label="Roles"
						to="/admin/roles"
					/>
				)}

				{account.permissions.includes(
					'settings.manage',
				) && (
					<>
						<SidebarLink
							collapsed={collapsed}
							icon={Settings}
							label="Settings"
							to="/admin/settings"
						/>

						<SidebarLink
							collapsed={collapsed}
							icon={Image}
							label="Media settings"
							to="/admin/settings/media"
						/>
					</>
				)}

				<SidebarLink
					collapsed={collapsed}
					icon={LockKeyhole}
					label="Account security"
					to="/admin/security"
				/>

				<button
					aria-expanded={!collapsed}
					className={`mt-4 flex min-h-9 items-center rounded-md px-2 hover:bg-muted ${
						collapsed
							? 'justify-center'
							: 'gap-2'
					}`}
					title={
						collapsed
							? 'Expand menu'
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
						Collapse menu
					</span>
				</button>
			</nav>
		</aside>
	);
}
