function degreesToRadians(degrees) {
	return (degrees * Math.PI) / 180;
}

export function getRotatedSize(width, height, rotation) {
	const radians = degreesToRadians(rotation);
	const sin = Math.abs(Math.sin(radians));
	const cos = Math.abs(Math.cos(radians));

	return {
		height: Math.round(width * sin + height * cos),
		width: Math.round(width * cos + height * sin),
	};
}

function loadImage(source) {
	return new Promise((resolve, reject) => {
		const image = new Image();
		image.onload = () => resolve(image);
		image.onerror = () => reject(new Error('Unable to load image for editing'));
		image.src = source;
	});
}

function canvasToBlob(canvas, mimeType) {
	return new Promise((resolve, reject) => {
		canvas.toBlob(
			(blob) => {
				if (blob) {
					resolve(blob);
					return;
				}

				reject(new Error('Unable to create edited image'));
			},
			mimeType,
			mimeType === 'image/jpeg' ? 0.92 : undefined,
		);
	});
}

function clampCrop(crop, width, height) {
	const x = Math.max(0, Math.min(Math.round(crop.x), width - 1));
	const y = Math.max(0, Math.min(Math.round(crop.y), height - 1));
	const cropWidth = Math.max(1, Math.min(Math.round(crop.width), width - x));
	const cropHeight = Math.max(1, Math.min(Math.round(crop.height), height - y));

	return {
		height: cropHeight,
		width: cropWidth,
		x,
		y,
	};
}

export async function createEditedImageBlob({
	cropPixels,
	flipHorizontal = false,
	flipVertical = false,
	mimeType,
	rotation = 0,
	source,
}) {
	const image = await loadImage(source);
	const sourceWidth = image.naturalWidth || image.width;
	const sourceHeight = image.naturalHeight || image.height;
	const rotatedSize = getRotatedSize(sourceWidth, sourceHeight, rotation);

	const rotationCanvas = document.createElement('canvas');
	rotationCanvas.width = rotatedSize.width;
	rotationCanvas.height = rotatedSize.height;

	const rotationContext = rotationCanvas.getContext('2d');
	if (!rotationContext) {
		throw new Error('Image editing is not supported by this browser');
	}

	if (mimeType === 'image/jpeg') {
		rotationContext.fillStyle = '#ffffff';
		rotationContext.fillRect(0, 0, rotationCanvas.width, rotationCanvas.height);
	}

	rotationContext.translate(rotationCanvas.width / 2, rotationCanvas.height / 2);
	rotationContext.rotate(degreesToRadians(rotation));
	rotationContext.drawImage(image, -sourceWidth / 2, -sourceHeight / 2);

	const crop = clampCrop(
		cropPixels ?? {
			height: rotationCanvas.height,
			width: rotationCanvas.width,
			x: 0,
			y: 0,
		},
		rotationCanvas.width,
		rotationCanvas.height,
	);

	const outputCanvas = document.createElement('canvas');
	outputCanvas.width = crop.width;
	outputCanvas.height = crop.height;

	const outputContext = outputCanvas.getContext('2d');
	if (!outputContext) {
		throw new Error('Image editing is not supported by this browser');
	}

	if (mimeType === 'image/jpeg') {
		outputContext.fillStyle = '#ffffff';
		outputContext.fillRect(0, 0, outputCanvas.width, outputCanvas.height);
	}

	outputContext.save();
	outputContext.translate(
		flipHorizontal ? outputCanvas.width : 0,
		flipVertical ? outputCanvas.height : 0,
	);
	outputContext.scale(flipHorizontal ? -1 : 1, flipVertical ? -1 : 1);
	outputContext.drawImage(
		rotationCanvas,
		crop.x,
		crop.y,
		crop.width,
		crop.height,
		0,
		0,
		crop.width,
		crop.height,
	);
	outputContext.restore();

	return canvasToBlob(outputCanvas, mimeType);
}

