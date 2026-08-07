import { Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { useAdminEditorDrawer } from '../components/admin/AdminEditorDrawer';
import MediaImageEditor from '../components/media/MediaImageEditor';
import { Button } from '../components/ui/button';
import {
	useBulkDeleteMedia,
	useDeleteMedia,
	useMedia,
	useUploadMedia,
} from '../query/mediaQuery';

export default function AdminMediaPage({
	canManageMedia = false,
	initialMedia = [],
}) {
	const { openEditor } = useAdminEditorDrawer();
	const media = useMedia({
		initialData: initialMedia,
		staleTime: 60_000,
	});
	const upload = useUploadMedia();
	const deleteMedia = useDeleteMedia();
	const bulkDelete = useBulkDeleteMedia();
	const [message, setMessage] = useState('');
	const [selected, setSelected] = useState(() => new Set());

	async function submit(event) {
		event.preventDefault();

		const formElement = event.currentTarget;
		const form = new FormData(formElement);
		const result = await upload.mutateAsync(form);

		setMessage(
			result.body?.message ??
				(result.ok
					? 'Image uploaded and variants generated'
					: 'Unable to upload image'),
		);

		if (result.ok) {
			formElement.reset();
		}
	}

	function toggleSelected(id) {
		setSelected((current) => {
			const next = new Set(current);

			if (next.has(id)) {
				next.delete(id);
			} else {
				next.add(id);
			}

			return next;
		});
	}

	function editAsset(asset) {
		setMessage('');

		openEditor({
			content: <MediaImageEditor asset={asset} />,
			description:
				'Crop, rotate, flip and edit the metadata for this media asset.',
			title: asset.original_filename,
		});
	}

	async function removeOne(asset) {
		if (asset.reference_count > 0) {
			setMessage(
				'This image is used by post revisions and cannot be deleted.',
			);
			return;
		}

		if (
			!globalThis.confirm(
				`Delete ${asset.original_filename}? This cannot be undone.`,
			)
		) {
			return;
		}

		const result = await deleteMedia.mutateAsync(asset.id);

		setMessage(
			result.body?.message ??
				(result.ok
					? 'Image deleted'
					: 'Unable to delete image'),
		);

		if (result.ok) {
			setSelected((current) => {
				const next = new Set(current);
				next.delete(asset.id);
				return next;
			});
		}
	}

	async function removeSelected() {
		const ids = [...selected];

		if (ids.length === 0) {
			return;
		}

		if (
			!globalThis.confirm(
				`Delete ${ids.length} selected image(s)? Images currently used by posts will be kept.`,
			)
		) {
			return;
		}

		const result = await bulkDelete.mutateAsync(ids);

		setMessage(
			result.body?.message ??
				(result.ok
					? 'Selected images processed'
					: 'Unable to delete selected images'),
		);

		if (result.ok) {
			const deletedIds = new Set(
				result.body?.data?.deletedIds ?? [],
			);

			setSelected(
				(current) =>
					new Set(
						[...current].filter(
							(id) => !deletedIds.has(id),
						),
					),
			);
		}
	}

	if (media.error) {
		return (
			<main className="p-6">
				<h1>Media Library</h1>
				<p role="alert">{media.error.message}</p>
			</main>
		);
	}

	const assets = media.data ?? [];
	const allSelected =
		assets.length > 0 &&
		assets.every(({ id }) => selected.has(id));

	return (
		<main className="grid gap-8 p-6">
			<div>
				<h1 className="text-4xl font-bold">Media Library</h1>
				<p className="mt-2 text-sm text-muted-foreground">
					Upload, edit and manage reusable images.
				</p>
			</div>

			<form
				className="grid max-w-xl gap-3"
				encType="multipart/form-data"
				onSubmit={submit}
			>
				<label>
					Image
					<input
						accept=".jpg,.jpeg,.png,image/jpeg,image/png"
						name="image"
						required
						type="file"
					/>
				</label>

				<label>
					Default alt text
					<input maxLength="500" name="defaultAltText" />
				</label>

				<button disabled={upload.isPending} type="submit">
					{upload.isPending ? 'Processing…' : 'Upload image'}
				</button>
			</form>

			{message && <p role="status">{message}</p>}

			{canManageMedia && assets.length > 0 && (
				<div className="flex flex-wrap items-center gap-3 border-y py-3">
					<button
						type="button"
						onClick={() =>
							setSelected(
								allSelected
									? new Set()
									: new Set(
											assets.map(({ id }) => id),
										),
							) 
						}
					>
						{allSelected ? 'Clear selection' : 'Select all'}
					</button>

					<span className="text-sm text-muted-foreground">
						{selected.size} selected
					</span>

					<button
						disabled={
							selected.size === 0 ||
							bulkDelete.isPending
						}
						type="button"
						onClick={removeSelected}
					>
						{bulkDelete.isPending
							? 'Deleting…'
							: 'Delete selected'}
					</button>
				</div>
			)}

			<section
				aria-label="Images"
				className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
			>
				{assets.map((asset) => {
					const thumbnail = asset.has_thumbnail
						? 'thumbnail'
						: 'original';
					const version = encodeURIComponent(
						asset.updated_at ?? '',
					);

					return (
						<article
							className="group relative overflow-hidden rounded-md border bg-background"
							key={asset.id}
						>
							{canManageMedia && (
								<label className="absolute left-2 top-2 z-10 flex size-8 cursor-pointer items-center justify-center rounded-md bg-background/90 shadow-sm backdrop-blur">
									<span className="sr-only">
										Select {asset.original_filename}
									</span>
									<input
										checked={selected.has(asset.id)}
										type="checkbox"
										onChange={() => toggleSelected(asset.id)}
									/>
								</label>
							)}

							{canManageMedia && (
								<div className="absolute right-2 top-2 z-10 flex gap-1">
									<Button
										aria-label={`Edit ${asset.original_filename}`}
										className="size-8 shadow-sm"
										size="icon"
										title="Edit image"
										type="button"
										variant="secondary"
										onClick={() => editAsset(asset)}
									>
										<Pencil aria-hidden="true" className="size-4" />
									</Button>

									<Button
										aria-label={`Delete ${asset.original_filename}`}
										className="size-8 shadow-sm"
										disabled={
											deleteMedia.isPending ||
											asset.reference_count > 0
										}
										size="icon"
										title={
											asset.reference_count > 0
												? 'This image is used by post revisions'
												: 'Delete image'
										}
										type="button"
										variant="destructive"
										onClick={() => removeOne(asset)}
									>
										<Trash2 aria-hidden="true" className="size-4" />
									</Button>
								</div>
							)}

							<img
								alt={asset.default_alt_text || ''}
								className="aspect-square w-full object-cover"
								loading="lazy"
								src={`/api/admin/media/${asset.id}/files/${thumbnail}?v=${version}`}
							/>

							<div className="p-3">
								<strong className="block truncate" title={asset.original_filename}>
									{asset.original_filename}
								</strong>
							</div>
						</article>
					);
				})}

				{assets.length === 0 && (
					<p>No images uploaded yet.</p>
				)}
			</section>
		</main>
	);
}
