import { useMemo, useState } from 'react';
import Cropper from 'react-easy-crop';

import {
	AdminEditorDrawerFooter,
	useAdminEditorDrawer,
} from '../admin/AdminEditorDrawer';
import { createEditedImageBlob } from '../../lib/imageEditing';
import {
	useReplaceMediaImage,
	useUpdateMediaMetadata,
} from '../../query/mediaQuery';

const aspectPresets = Object.freeze([
	{ label: 'Original', value: 'original' },
	{ label: 'Square · 1:1', value: '1' },
	{ label: 'Landscape · 4:3', value: String(4 / 3) },
	{ label: 'Photo · 3:2', value: String(3 / 2) },
	{ label: 'Wide · 16:9', value: String(16 / 9) },
]);

function metadataFromAsset(asset) {
	return {
		caption: asset.caption ?? '',
		defaultAltText: asset.default_alt_text ?? '',
		description: asset.description ?? '',
		filename: asset.original_filename,
		title: asset.title ?? '',
	};
}

function normalizeRotation(value) {
	return ((value % 360) + 360) % 360;
}

export default function MediaImageEditor({ asset }) {
	const { closeEditor } = useAdminEditorDrawer();
	const replaceImage = useReplaceMediaImage();
	const updateMetadata = useUpdateMediaMetadata();
	const [metadata, setMetadata] = useState(() => metadataFromAsset(asset));
	const [crop, setCrop] = useState({ x: 0, y: 0 });
	const [cropPixels, setCropPixels] = useState(null);
	const [zoom, setZoom] = useState(1);
	const [rotation, setRotation] = useState(0);
	const [aspectPreset, setAspectPreset] = useState('original');
	const [flipHorizontal, setFlipHorizontal] = useState(false);
	const [flipVertical, setFlipVertical] = useState(false);
	const [imageChanged, setImageChanged] = useState(false);
	const [message, setMessage] = useState('');

	const source = `/api/admin/media/${asset.id}/files/original?v=${encodeURIComponent(
		asset.updated_at ?? '',
	)}`;

	const aspect = useMemo(() => {
		if (aspectPreset !== 'original') {
			return Number(aspectPreset);
		}

		const quarterTurn = normalizeRotation(rotation) % 180 !== 0;
		return quarterTurn
			? asset.height / asset.width
			: asset.width / asset.height;
	}, [aspectPreset, asset.height, asset.width, rotation]);

	const saving = replaceImage.isPending || updateMetadata.isPending;

	function markCrop(nextCrop) {
		setCrop(nextCrop);
		setImageChanged(true);
	}

	function markZoom(nextZoom) {
		setZoom(nextZoom);
		setImageChanged(true);
	}

	function rotateBy(degrees) {
		setRotation((current) => current + degrees);
		setImageChanged(true);
	}

	function chooseAspect(value) {
		setAspectPreset(value);
		setImageChanged(true);
	}

	function resetImage() {
		setCrop({ x: 0, y: 0 });
		setCropPixels(null);
		setZoom(1);
		setRotation(0);
		setAspectPreset('original');
		setFlipHorizontal(false);
		setFlipVertical(false);
		setImageChanged(false);
		setMessage('');
	}

	async function save(event) {
		event.preventDefault();
		setMessage('');

		try {
			if (imageChanged) {
				if (!cropPixels) {
					setMessage('The image editor is still preparing the crop area.');
					return;
				}

				const blob = await createEditedImageBlob({
					cropPixels,
					flipHorizontal,
					flipVertical,
					mimeType: asset.mime_type,
					rotation,
					source,
				});

				const form = new FormData();
				form.set('image', blob, metadata.filename);

				const imageResult = await replaceImage.mutateAsync({
					form,
					id: asset.id,
				});

				if (!imageResult.ok) {
					setMessage(imageResult.body?.message ?? 'Unable to save image changes');
					return;
				}
			}

			const metadataResult = await updateMetadata.mutateAsync({
				id: asset.id,
				...metadata,
			});

			if (!metadataResult.ok) {
				setMessage(metadataResult.body?.message ?? 'Unable to save image metadata');
				return;
			}

			closeEditor();
		} catch (error) {
			setMessage(error instanceof Error ? error.message : 'Unable to save image changes');
		}
	}

	return (
		<form className="grid h-full min-h-0 grid-rows-[minmax(0,1fr)_auto]" onSubmit={save}>
			<div className="grid min-h-0 gap-6 overflow-y-auto p-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,0.8fr)]">
				<section className="grid min-w-0 content-start gap-4">
					<div className="relative min-h-[28rem] overflow-hidden rounded-lg border bg-black xl:min-h-[36rem]">
						<Cropper
							aspect={aspect}
							crop={crop}
							image={source}
							maxZoom={4}
							minZoom={1}
							rotation={rotation}
							showGrid
							zoom={zoom}
							onCropChange={markCrop}
							onCropComplete={(_area, pixels) => setCropPixels(pixels)}
							onZoomChange={markZoom}
						/>
					</div>

					<div className="grid gap-4 rounded-lg border p-4">
						<div className="grid gap-2">
							<label className="text-sm font-medium" htmlFor={`media-aspect-${asset.id}`}>
								Crop ratio
							</label>
							<select
								className="h-9 rounded-md border bg-background px-3 text-sm"
								id={`media-aspect-${asset.id}`}
								value={aspectPreset}
								onChange={(event) => chooseAspect(event.target.value)}
							>
								{aspectPresets.map((preset) => (
									<option key={preset.value} value={preset.value}>
										{preset.label}
									</option>
								))}
							</select>
						</div>

						<div className="grid gap-2">
							<div className="flex items-center justify-between gap-4">
								<label className="text-sm font-medium" htmlFor={`media-zoom-${asset.id}`}>
									Zoom
								</label>
								<span className="text-sm text-muted-foreground">{zoom.toFixed(2)}×</span>
							</div>
							<input
								id={`media-zoom-${asset.id}`}
								max="4"
								min="1"
								step="0.01"
								type="range"
								value={zoom}
								onChange={(event) => markZoom(Number(event.target.value))}
							/>
						</div>

						<div className="flex flex-wrap gap-2">
							<button className="rounded-md border px-3 py-2 text-sm" type="button" onClick={() => rotateBy(-90)}>
								Rotate left
							</button>
							<button className="rounded-md border px-3 py-2 text-sm" type="button" onClick={() => rotateBy(90)}>
								Rotate right
							</button>
							<button
								aria-pressed={flipHorizontal}
								className="rounded-md border px-3 py-2 text-sm"
								type="button"
								onClick={() => {
									setFlipHorizontal((current) => !current);
									setImageChanged(true);
								}}
							>
								Flip horizontal
							</button>
							<button
								aria-pressed={flipVertical}
								className="rounded-md border px-3 py-2 text-sm"
								type="button"
								onClick={() => {
									setFlipVertical((current) => !current);
									setImageChanged(true);
								}}
							>
								Flip vertical
							</button>
							<button className="rounded-md border px-3 py-2 text-sm" type="button" onClick={resetImage}>
								Reset image
							</button>
						</div>

						{(flipHorizontal || flipVertical) && (
							<p className="text-xs text-muted-foreground">
								Flip is applied to the cropped result when you save.
							</p>
						)}
					</div>
				</section>

				<aside className="grid min-w-0 content-start gap-4">
					<div className="rounded-lg border p-4">
						<h3 className="font-semibold">Image information</h3>
						<dl className="mt-3 grid gap-2 text-sm">
							<div className="flex justify-between gap-4">
								<dt className="text-muted-foreground">Dimensions</dt>
								<dd>{asset.width} × {asset.height}</dd>
							</div>
							<div className="flex justify-between gap-4">
								<dt className="text-muted-foreground">Type</dt>
								<dd>{asset.mime_type}</dd>
							</div>
							<div className="flex justify-between gap-4">
								<dt className="text-muted-foreground">Usage</dt>
								<dd>{asset.reference_count} revision(s)</dd>
							</div>
						</dl>
					</div>

					<label className="grid gap-1 text-sm">
						<span className="font-medium">Filename</span>
						<input
							className="h-9 rounded-md border bg-background px-3"
							maxLength="255"
							value={metadata.filename}
							onChange={(event) => setMetadata({ ...metadata, filename: event.target.value })}
						/>
					</label>

					<label className="grid gap-1 text-sm">
						<span className="font-medium">Alt text</span>
						<input
							className="h-9 rounded-md border bg-background px-3"
							maxLength="500"
							value={metadata.defaultAltText}
							onChange={(event) => setMetadata({ ...metadata, defaultAltText: event.target.value })}
						/>
					</label>

					<label className="grid gap-1 text-sm">
						<span className="font-medium">Title</span>
						<input
							className="h-9 rounded-md border bg-background px-3"
							maxLength="255"
							value={metadata.title}
							onChange={(event) => setMetadata({ ...metadata, title: event.target.value })}
						/>
					</label>

					<label className="grid gap-1 text-sm">
						<span className="font-medium">Caption</span>
						<textarea
							className="min-h-24 rounded-md border bg-background p-3"
							maxLength="2000"
							value={metadata.caption}
							onChange={(event) => setMetadata({ ...metadata, caption: event.target.value })}
						/>
					</label>

					<label className="grid gap-1 text-sm">
						<span className="font-medium">Description</span>
						<textarea
							className="min-h-32 rounded-md border bg-background p-3"
							maxLength="5000"
							value={metadata.description}
							onChange={(event) => setMetadata({ ...metadata, description: event.target.value })}
						/>
					</label>

					{asset.reference_count > 0 && (
						<p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
							This image is already used by post revisions. Saving image changes updates every place that uses this media asset.
						</p>
					)}

					{message && <p role="alert" className="text-sm">{message}</p>}
				</aside>
			</div>

			<AdminEditorDrawerFooter>
				<button
					className="rounded-md border px-4 py-2 text-sm"
					disabled={saving}
					type="button"
					onClick={closeEditor}
				>
					Cancel
				</button>
				<button
					className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground"
					disabled={saving}
					type="submit"
				>
					{saving ? 'Saving…' : 'Save changes'}
				</button>
			</AdminEditorDrawerFooter>
		</form>
	);
}

