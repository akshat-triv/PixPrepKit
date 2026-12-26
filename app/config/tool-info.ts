import type { ToolSlug } from './tools'

export interface ToolGuideCard {
  icon: string
  title: string
  body: string
}

export interface FaqPart {
  text: string
  href?: string
}

export interface ToolFaqItem {
  q: string
  a: FaqPart[]
}

export interface ToolInfo {
  description: string
  heading: string
  cards: ToolGuideCard[]
  faqs: ToolFaqItem[]
}

const text = (value: string): FaqPart => ({ text: value })
const link = (label: string, href: string): FaqPart => ({ text: label, href })

export const toolInfo: Record<ToolSlug, ToolInfo> = {
  'compress-image': {
    description: 'Reduce file size or set a limit for each image, in your browser.',
    heading: 'Which setting should I use?',
    cards: [
      {
        icon: 'sliders',
        title: 'Quality',
        body: 'For photos you want to share. Start at 80% for JPG or WebP, or use Smart PNG compression, then check the detail in the preview.',
      },
      {
        icon: 'file',
        title: 'Maximum size',
        body: 'For forms with a file size limit. If the form says 100 KB or less, enter 100 KB. That limit means at most 100,000 bytes.',
      },
    ],
    faqs: [
      {
        q: 'How can I compress an image to 100 KB?',
        a: [
          text('Choose Maximum size, then pick the 100 KB preset or enter a custom limit. Download the result and check the reported size. If the target is not met, try '),
          link('Resize Image', '/resize-image'),
          text(' first, or allow smaller dimensions so the tool can reduce width and height as well as quality.'),
        ],
      },
      {
        q: 'Why is my image still larger than the selected limit?',
        a: [
          text('A very detailed or already large photograph may not fit the budget at the current dimensions. The tool reports when a target is not met rather than claiming success. Resize the image, choose JPG or WebP, or allow smaller dimensions and try again.'),
        ],
      },
      {
        q: 'Will compressing an image reduce its quality?',
        a: [
          text('JPG and WebP compression is lossy, so some detail can change. PNG Smart may combine similar colours, while PNG Lossless keeps every pixel unchanged. Compare the preview before you use the file.'),
        ],
      },
      {
        q: 'Does compression change image dimensions?',
        a: [
          text('Not unless you allow smaller dimensions in maximum-size mode and the original size cannot meet the limit. Lossless PNG never resizes. Smaller dimensions can affect readability.'),
        ],
      },
      {
        q: 'Why is my PNG file still large after compression?',
        a: [
          text('Lossless PNG optimization keeps every pixel and may not shrink an already compact file. Smart can reduce colours, including for graphics with transparency. Choose WebP when a photographic PNG is still too large.'),
        ],
      },
      {
        q: 'Can I compress several images at once?',
        a: [
          text('Yes. You can add up to 20 still JPG, PNG or WebP files, each up to 25 MB. Valid images are kept if another file cannot be opened. Each image is compressed with the same settings. One result downloads directly; several results download as pixprepkit-compressed.zip.'),
        ],
      },
    ],
  },
  'resize-image': {
    description: 'Change pixel dimensions or scale by percentage, in your browser.',
    heading: 'How should I resize my image?',
    cards: [
      {
        icon: 'ruler',
        title: 'Pixel dimensions',
        body: 'Use pixels when a form, website or print layout asks for an exact width or height, such as 1200 px wide. Keep aspect ratio on unless you have a reason to change the shape.',
      },
      {
        icon: 'percent',
        title: 'Percentage',
        body: 'Use percentage when you want a smaller or larger copy without calculating pixels. A 400 × 200 image at 50% becomes 200 × 100 when the proportions stay the same.',
      },
      {
        icon: 'ratio',
        title: 'Aspect ratio',
        body: 'Keep aspect ratio to avoid stretching faces or logos. A batch fits each image inside the size you enter, unless you choose Stretch to exact size. Enlargement stays off unless you allow it.',
      },
    ],
    faqs: [
      {
        q: 'Will resizing make my photo look sharper?',
        a: [
          text('No. Making an image larger cannot add real detail. Enlargement is off by default, so a smaller source stays at its original size unless you allow it.'),
        ],
      },
      {
        q: 'What happens if I set both width and height?',
        a: [
          text('With one image and Keep aspect ratio on, the tool follows the width you last changed and calculates the matching height. Turn the lock off only if you need an exact box and accept a possible change in proportions.'),
        ],
      },
      {
        q: 'How does batch resizing work?',
        a: [
          text('Each image is fitted inside the width and height you enter, unless you choose Stretch to exact size. That keeps mixed portrait and landscape photos from being distorted. Percentage mode scales every image by the same amount. One result downloads directly; several results download as pixprepkit-resized.zip.'),
        ],
      },
      {
        q: 'Should I resize before compressing?',
        a: [
          text('Often yes. If a file must stay under a strict limit such as 50 KB, reducing dimensions first usually helps more than quality alone. After resizing, use '),
          link('Compress Image', '/compress-image'),
          text(' if you still need a smaller file.'),
        ],
      },
      {
        q: 'What is the largest size I can use?',
        a: [
          text('Width and height can be up to 8192 px, within the shared 32 megapixel limit. Very large outputs can fail on a device with limited memory, so use the smallest size that still looks right.'),
        ],
      },
      {
        q: 'Does resizing upload my images?',
        a: [
          text('No. Resizing happens in this browser. PixPrepKit does not upload the photos you edit. Opening the website still involves ordinary page requests for the site itself.'),
        ],
      },
    ],
  },
  'convert-image': {
    description: 'Convert still JPG, PNG and WebP files in your browser.',
    heading: 'Which image format should I choose?',
    cards: [
      {
        icon: 'photo',
        title: 'JPG',
        body: 'Best for photographs. JPG files are usually smaller than PNG, but they are lossy and cannot store transparency. Transparent pixels are filled with the background colour you choose.',
      },
      {
        icon: 'layers',
        title: 'PNG',
        body: 'Best for logos, screenshots, diagrams and images that need a transparent background. PNG is lossless, so the quality slider does not apply and the file may stay larger.',
      },
      {
        icon: 'spark',
        title: 'WebP',
        body: 'Best when you want a compact web image and the destination accepts WebP. You can keep transparency and adjust quality. Some older apps still expect JPG or PNG.',
      },
    ],
    faqs: [
      {
        q: 'When should I convert PNG to JPG?',
        a: [
          text('Convert a photograph from PNG to JPG when you need a smaller file and do not need transparency. Choose a fill colour first if the PNG has transparent areas, because JPG cannot keep them.'),
        ],
      },
      {
        q: 'Why did my transparent background become white?',
        a: [
          text('JPG has no transparency. The tool fills those pixels with the JPEG background colour, which starts as white. Save as PNG or WebP if you need to keep a transparent background.'),
        ],
      },
      {
        q: 'Does converting change the image size in pixels?',
        a: [
          text('No. Conversion keeps the width and height. One converted file downloads directly; several files download as pixprepkit-converted.zip. If you also need different dimensions, use '),
          link('Resize Image', '/resize-image'),
          text(' before or after converting.'),
        ],
      },
      {
        q: 'What does “keep the original file” do?',
        a: [
          text('If the image is already in the format you selected, this option downloads the original file instead of encoding it again. Metadata in that original file may remain. Leave the option off if you want a newly encoded copy.'),
        ],
      },
      {
        q: 'Can I convert HEIC, GIF or SVG files?',
        a: [
          text('No. This tool accepts still JPG, PNG and WebP images only. Animated files are not supported. Convert those files in another app first if you need to use them here.'),
        ],
      },
      {
        q: 'Should I convert before removing a background?',
        a: [
          text('No, you can start with JPG, PNG or WebP. '),
          link('Remove Background', '/remove-background'),
          text(' can separate the subject automatically with AI, or remove a plain background by colour in Manual mode. Save the result as PNG or WebP if you need transparency.'),
        ],
      },
    ],
  },
  'crop-image': {
    description: 'Trim to a size, shape or aspect ratio, in your browser.',
    heading: 'Which aspect ratio should I use?',
    cards: [
      {
        icon: 'square',
        title: 'Square 1:1',
        body: 'Useful for profile photos, product thumbnails and many social posts. Keep the subject near the centre if the crop will later appear in a circle.',
      },
      {
        icon: 'crop',
        title: 'Portrait and landscape',
        body: '4:5 suits many portrait posts. 16:9 and 3:2 suit wide photos and video stills. 9:16 is a tall frame for stories and phone screens.',
      },
      {
        icon: 'ratio',
        title: 'Freeform or original',
        body: 'Use freeform when you only need to remove extra space. Original keeps the current proportions while you drag the crop. You can also type exact pixel values.',
      },
    ],
    faqs: [
      {
        q: 'Does cropping change the rest of the photo?',
        a: [
          text('Cropping keeps the pixels inside the box and discards the rest. It does not stretch the remaining area. If you need a specific pixel size after cropping, use '),
          link('Resize Image', '/resize-image'),
          text('.'),
        ],
      },
      {
        q: 'How do I move or resize the crop?',
        a: [
          text('Drag inside the selection to move it. Drag an edge or corner to resize it, or drag in the darkened area to draw a new crop. A fixed ratio stays locked while you resize. Rotation and flips keep the same part of the photo selected. Reset crop restores the largest selection for the current ratio. Start over clears the image and restores the default settings.'),
        ],
      },
      {
        q: 'Can I crop to an exact width and height?',
        a: [
          text('Yes. Enter width and height in pixels. Open Position if you need exact X and Y coordinates. Choose a ratio preset first if the output must stay square, 16:9 or another fixed shape.'),
        ],
      },
      {
        q: 'Which format should I save after cropping?',
        a: [
          text('PNG is the default and keeps transparency. Use JPG for a smaller photograph with no transparency; transparent pixels are filled with the JPEG background. WebP keeps transparency when the browser can export it.'),
        ],
      },
      {
        q: 'Can I crop several images in one go?',
        a: [
          text('No. Crop Image works with one image at a time so you can place the box carefully. Open the next file after you download the current crop.'),
        ],
      },
      {
        q: 'Does cropping send my photo anywhere?',
        a: [
          text('No. Cropping runs in this browser. The photo is not uploaded to PixPrepKit for processing. Keep the original file if you may need it later.'),
        ],
      },
    ],
  },
  'image-to-pdf': {
    description: 'Turn one or more images into a single PDF, in your browser.',
    heading: 'Preparing images for a PDF',
    cards: [
      {
        icon: 'stack',
        title: 'Page order',
        body: 'Each image becomes one page, in the order shown in the list. Add more images, drag a page, or use Move up and Move down. A file that cannot be read blocks export until you remove it.',
      },
      {
        icon: 'file',
        title: 'Page size and orientation',
        body: 'A4 and US Letter are the usual print sizes. Auto orientation follows each image. Fit image at 96 ppi sizes the page to the photo instead of a standard sheet.',
      },
      {
        icon: 'ruler',
        title: 'Margins and readability',
        body: 'The default 10 mm margin keeps content away from the edge. Images keep their aspect ratio and sit on a white page. Very small text in a photo may still be hard to read after fitting.',
      },
    ],
    faqs: [
      {
        q: 'Can I combine several photos into one PDF?',
        a: [
          text('Yes. Add up to 20 still images, including extra pages after the first upload. Each one is placed on its own page. If you instead want the photos joined into a single image, use '),
          link('Combine Images', '/combine-images'),
          text('.'),
        ],
      },
      {
        q: 'Should I use A4 or US Letter?',
        a: [
          text('Use the paper size expected by the printer or the person receiving the file. A4 is common in much of the world; US Letter is common in the United States and Canada.'),
        ],
      },
      {
        q: 'Why is there white space around my image?',
        a: [
          text('The preview shows the white page, margins and fitted image. A photo with different proportions from the page will leave space on two sides. Reduce the margin if you need the image larger.'),
        ],
      },
      {
        q: 'Will the PDF stay small enough to email?',
        a: [
          text('The PDF size depends on the images you add. If the file is too large, compress or resize the photos first with '),
          link('Compress Image', '/compress-image'),
          text(', then create the PDF again.'),
        ],
      },
      {
        q: 'What happens if one image cannot be opened?',
        a: [
          text('That page is marked as invalid and Download stays unavailable until you remove or replace the file. Other valid pages are kept so you do not have to start again.'),
        ],
      },
      {
        q: 'Are my photos uploaded to make the PDF?',
        a: [
          text('No. The PDF is created in this browser from the images you add. PixPrepKit does not receive those photos or keep a copy of the PDF.'),
        ],
      },
    ],
  },
  'combine-images': {
    description: 'Join photos in a row, stack, grid or collage, in your browser.',
    heading: 'How should I arrange my images?',
    cards: [
      {
        icon: 'columns',
        title: 'Rows, stacks, grids and collages',
        body: 'Place images side by side, top to bottom, in a grid, or in a collage. Auto-fit scales photos to a common height or width. Original size keeps each photo’s pixel dimensions.',
      },
      {
        icon: 'stack',
        title: 'Arrange and adjust',
        body: 'Select a photo on the canvas or in the list. Drag one photo onto another to swap them, or switch to Adjust to move and zoom a photo inside its frame.',
      },
      {
        icon: 'sliders',
        title: 'Gap, padding and export',
        body: 'Gap adds space between images. Padding adds space around the outside. Save as PNG or WebP with transparency, or JPG with a solid background.',
      },
    ],
    faqs: [
      {
        q: 'Do I need to resize images first?',
        a: [
          text('No. Auto-fit scales photos to a matching height in a row or a matching width in a stack, without stretching. Choose Original size if you need pixel-perfect joining.'),
        ],
      },
      {
        q: 'How many images do I need?',
        a: [
          text('Add at least two valid images. You can include up to 20, and you can add more photos later without starting over. Download stays unavailable until two or more files can be used and none of the selected files are in error.'),
        ],
      },
      {
        q: 'Can I change the order?',
        a: [
          text('Yes. Drag photos on the canvas to swap them, or use Move up and Move down in the list. The preview follows that order.'),
        ],
      },
      {
        q: 'How do Fit and Fill work?',
        a: [
          text('Fit keeps the whole photo visible inside its cell. Fill covers the cell and may crop the edges. You can drag and zoom a filled photo to choose the visible area.'),
        ],
      },
      {
        q: 'How do I keep a transparent background?',
        a: [
          text('Turn on Transparent background and save as PNG or WebP. JPG cannot store transparency, so a solid background colour is used instead.'),
        ],
      },
      {
        q: 'Do combined images leave this device?',
        a: [
          text('No. Combining happens in this browser. The photos you add are not uploaded to PixPrepKit. Download the result before you leave or refresh the page.'),
        ],
      },
    ],
  },
  'watermark-image': {
    description: 'Add a visual signature, logo or text overlay, in your browser.',
    heading: 'Signatures and watermarks',
    cards: [
      {
        icon: 'pen',
        title: 'Visual signatures',
        body: 'Draw, upload or type a signature and place it on an image you are authorised to sign. This is a picture of a signature on the photo. It is not identity verification, a digital certificate or a guarantee of legal effect.',
      },
      {
        icon: 'stamp',
        title: 'Watermarks',
        body: 'Add text or a logo to mark ownership or draft status. Use a single overlay or a repeated pattern, then adjust size, outline and shadow so the mark stays readable.',
      },
      {
        icon: 'sliders',
        title: 'Placement and opacity',
        body: 'Drag, resize or rotate the overlay, or use the nine position presets. Lower opacity to keep the photo readable. A margin keeps the mark away from the edge. Opacity 0 leaves a lossless PNG unchanged.',
      },
    ],
    faqs: [
      {
        q: 'Is a signature added here a legal digital signature?',
        a: [
          text('No. The tool draws a visual mark on the image. It does not verify who signed, create a cryptographic signature or prove that a document is authentic. Use it only on images you are authorised to sign.'),
        ],
      },
      {
        q: 'How can I sign a scanned signature?',
        a: [
          text('Choose Sign, then upload a photo of the signature. Optional paper cleanup can remove a pale background, but a high tolerance can also fade light strokes. Check the preview before you download.'),
        ],
      },
      {
        q: 'Will the watermark stay visible on every photo?',
        a: [
          text('The same content and styling apply to every image. You can keep one placement for the batch or adjust the current image only. Preview another photo if some files are much lighter or darker. One result downloads directly; several results download as pixprepkit-watermarked.zip.'),
        ],
      },
      {
        q: 'Should I save as PNG or JPG?',
        a: [
          text('PNG keeps sharp text, logo transparency and drawn signatures. JPG is smaller for photographs and uses a background colour for transparent pixels. WebP can keep transparency. Check a thin signature after export if the mark must stay crisp.'),
        ],
      },
      {
        q: 'Do my signature strokes leave this device?',
        a: [
          text('Drawing, typing and placing a signature happen in this browser. The overlay is not sent to a server for processing. Clear the tool with Start over when you have finished with a confidential image.'),
        ],
      },
      {
        q: 'Can I put a signed image into a PDF?',
        a: [
          text('Yes. Download the signed image, then add it to '),
          link('Image to PDF', '/image-to-pdf'),
          text(' if you need a document page. The PDF still contains only the visual overlay.'),
        ],
      },
    ],
  },
  'remove-background': {
    description: 'Remove image backgrounds automatically with on-device AI or manual colour matching, in your browser.',
    heading: 'Auto AI and manual editing',
    cards: [
      {
        icon: 'spark',
        title: 'Automatic on-device AI',
        body: 'Auto mode uses a lightweight U²-NetP model running locally via WebAssembly for portraits, products, animals and everyday objects. The first run downloads about 16 MB of model and runtime files, which your browser may cache for later visits.',
      },
      {
        icon: 'contrast',
        title: 'Manual colour removal & brushes',
        body: 'Switch to Manual mode to remove solid or uniform studio, paper or screenshot backdrops by colour without downloading the AI model. Refine any result with Erase and Restore brushes, edge feathering, zoom and undo.',
      },
      {
        icon: 'layers',
        title: 'Transparency and backgrounds',
        body: 'Export a transparent PNG or WebP, or replace the backdrop with a solid colour, a custom image or a blurred version of the original. The checkerboard is only a preview and is never exported.',
      },
    ],
    faqs: [
      {
        q: 'How does automatic background removal work privately?',
        a: [
          text('Auto mode runs the open-source U²-NetP segmentation model directly in your browser using WebAssembly. Your image is not uploaded. The first time you click Remove background, your browser downloads the model (about 4.4 MB) and the WebAssembly runtime (about 12 MB). It may cache them, so later runs can often skip the download.'),
        ],
      },
      {
        q: 'When should I use Manual mode instead of Auto?',
        a: [
          text('Manual mode matches a colour you choose and does not need the AI download. It works best for plain studio backdrops, logos, product shots on white paper, or screenshots. It is also the option to use if your browser cannot run the AI model. Switching modes keeps the current cut-out, but changing a manual colour setting can replace it. Use Undo to go back.'),
        ],
      },
      {
        q: 'How should I handle fine hair, shadows or complex backgrounds?',
        a: [
          text('AI and colour matching can both miss details around fine hair, fur, glass or soft shadows. Busy backgrounds and subjects that blend into the background are also harder to separate. Zoom in, use the Erase and Restore brushes to touch up details, and try the Refine edges controls (feather, smooth, expand/contract) for cleaner boundaries.'),
        ],
      },
      {
        q: 'Which format should I download?',
        a: [
          text('Use PNG or WebP when you need a transparent background. JPG does not support transparency, so it requires a solid colour, custom image, or blurred background. '),
          link('Convert Image', '/convert-image'),
          text(' can change the format later if needed.'),
        ],
      },
      {
        q: 'Why was my image rejected?',
        a: [
          text('Background removal accepts one still JPG, PNG or WebP image up to 25 MB, 4096 px per side and 8 megapixels. Resize a larger photo first with '),
          link('Resize Image', '/resize-image'),
          text(', then try again.'),
        ],
      },
      {
        q: 'Can I add a watermark after removing the background?',
        a: [
          text('Yes. Download a PNG with transparency, then open '),
          link('Sign & Watermark', '/watermark-image'),
          text(' if you need a logo or text overlay on the cut-out image.'),
        ],
      },
    ],
  },
}
