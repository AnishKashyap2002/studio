
import type { Shape, Point } from './types';


/**
 * Sets the line dash style on the canvas context.
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {'solid' | 'dashed' | 'dotted'} style - The desired line style.
 */
export function setLineDash(ctx: CanvasRenderingContext2D, style: 'solid' | 'dashed' | 'dotted') {
  switch (style) {
    case 'dashed':
      ctx.setLineDash([10, 10]);
      break;
    case 'dotted':
      ctx.setLineDash([2, 5]);
      break;
    case 'solid':
    default:
      ctx.setLineDash([]);
      break;
  }
}


/**
 * Implements word wrapping for text on the canvas.
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {string} text - The text to be wrapped.
 * @param {number} maxWidth - The maximum width for a line of text.
 * @returns {string[]} An array of strings, where each string is a line of wrapped text.
 */
export function getWrappedText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
    if (!text) return [];
    const words = text.split(' ');
    const lines: string[] = [];
    let currentLine = '';

    for (const word of words) {
        // Handle newline characters explicitly
        const subWords = word.split('\n');
        for (let i = 0; i < subWords.length; i++) {
            const subWord = subWords[i];
            const testLine = currentLine + (currentLine ? ' ' : '') + subWord;
            const metrics = ctx.measureText(testLine);
            const testWidth = metrics.width;
            
            // If text is very big and doesn't fit, it should still be multiline.
            if (testWidth > maxWidth && currentLine) {
                lines.push(currentLine);
                currentLine = subWord;
            } else {
                currentLine = testLine;
            }
            // If there was a newline, push the current line and reset
            if (i < subWords.length - 1) {
                lines.push(currentLine);
                currentLine = '';
            }
        }
    }
    lines.push(currentLine);
    return lines;
}

/**
 * Measures the dimensions of a text block, including padding.
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {Shape} shape - The shape containing the text to measure.
 * @returns An object with the calculated padded width and height.
 */
export function measureText(ctx: CanvasRenderingContext2D, shape: Shape) {
  const textToDraw = shape.text || '';
  const fontSize = 16;
  const fontFamily = 'sans-serif';
  const lineHeight = 1.4;
  const textPadding = 10;
  
  ctx.font = `${fontSize}px ${fontFamily}`;
  
  let maxWidth;
  if (shape.type === 'text') {
    // For independent text, start with a reasonable default and let it expand.
    maxWidth = Math.max(shape.width - (textPadding * 2), 150); 
  } else if ((shape.type === 'arrow' || shape.type === 'line')) {
    maxWidth = 150;
  } else {
    maxWidth = shape.width - (textPadding * 2);
  }

  const lines = getWrappedText(ctx, textToDraw, maxWidth);
  let textWidth = 0;
  lines.forEach(line => {
    const metrics = ctx.measureText(line || " ");
    if(metrics.width > textWidth) {
      textWidth = metrics.width;
    }
  });

  const textHeight = lines.length * fontSize * lineHeight;
  // Adjust padding calculation for a more snug fit
  const paddedWidth = textWidth + textPadding * 2;
  const paddedHeight = textHeight + textPadding * 2 - (lines.length > 1 ? (fontSize * (lineHeight-1)) : 0);

  return { lines, paddedWidth, paddedHeight, lineHeight, fontSize, textPadding };
}


/**
 * The main rendering function for all shape types. It draws a single shape onto the canvas context.
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {Shape} shape - The shape object to draw.
 * @param {boolean} [isEditingText=false] - Whether the text on this shape is currently being edited.
 *                                           If true, the text is not drawn, as the textarea handles it.
 */
export function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, isEditingText: boolean = false) {
  ctx.save(); // Save the current canvas state
  ctx.strokeStyle = shape.strokeColor;
  ctx.fillStyle = shape.fillColor;
  ctx.lineWidth = shape.strokeWidth;
  setLineDash(ctx, shape.strokeStyle);
  
  ctx.beginPath();
  
  switch (shape.type) {
    case 'freehand':
    case 'refiner':
      if (shape.points && shape.points.length > 0) {
        ctx.moveTo(shape.points[0].x, shape.points[0].y);
        for (let i = 1; i < shape.points.length; i++) {
          ctx.lineTo(shape.points[i].x, shape.points[i].y);
        }
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
      }
      break;
    case 'rectangle':
    case 'square':
      ctx.rect(shape.x, shape.y, shape.width, shape.height);
      break;
    case 'circle':
      ctx.ellipse(shape.x + shape.width / 2, shape.y + shape.height / 2, shape.width / 2, shape.height / 2, 0, 0, 2 * Math.PI);
      break;
    case 'triangle':
      ctx.moveTo(shape.x + shape.width / 2, shape.y);
      ctx.lineTo(shape.x + shape.width, shape.y + shape.height);
      ctx.lineTo(shape.x, shape.y + shape.height);
      ctx.closePath();
      break;
    case 'line':
      if (shape.points && shape.points.length > 1) {
        ctx.moveTo(shape.points[0].x, shape.points[0].y);
        ctx.lineTo(shape.points[1].x, shape.points[1].y);
        ctx.stroke();
      }
      break;
    case 'arrow':
      if (shape.points && shape.points.length > 1) {
        const fromx = shape.points[0].x;
        const fromy = shape.points[0].y;
        const tox = shape.points[1].x;
        const toy = shape.points[1].y;
        const headlen = Math.max(10, shape.strokeWidth * 3); // Arrowhead size
        const dx = tox - fromx;
        const dy = toy - fromy;
        const angle = Math.atan2(dy, dx);
        // Draw the line
        ctx.moveTo(fromx, fromy);
        ctx.lineTo(tox, toy);
        ctx.stroke();
        // Draw the arrowhead
        ctx.beginPath();
        ctx.moveTo(tox, toy);
        ctx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(tox, toy);
        ctx.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
        ctx.stroke();
      }
      break;
    case 'text':
       // For text shapes, draw a rectangle representing its bounding box, but only if it's selected.
       // The main purpose is to provide a visible area for selection/interaction.
       // The actual text is drawn in the text rendering part below.
       // To make it less intrusive, we can make it transparent or very light.
      ctx.rect(shape.x - shape.width/2, shape.y - shape.height/2, shape.width, shape.height);
      break;
  }

  // Apply fill and stroke for closed shapes
  if (shape.type !== 'freehand' && shape.type !== 'text' && shape.type !== 'refiner' && shape.type !== 'line' && shape.type !== 'arrow') {
    if (shape.fillColor && shape.fillColor !== 'transparent') {
      ctx.fill();
    }
    if (shape.strokeColor && shape.strokeWidth > 0) {
      ctx.stroke();
    }
  }

  // Don't draw the text on the canvas if it's currently being edited in the textarea.
  const textToDraw = isEditingText ? '' : shape.text;
  if (textToDraw) {
    const { lines, paddedWidth, paddedHeight, lineHeight, fontSize } = measureText(ctx, shape);
    
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    
    let centerX, centerY;
    
    if ((shape.type === 'arrow' || shape.type === 'line') && shape.points) {
      centerX = (shape.points[0].x + shape.points[1].x) / 2;
      centerY = (shape.points[0].y + shape.points[1].y) / 2;
    } else if (shape.type === 'text') {
      centerX = shape.x;
      centerY = shape.y;
    } else {
      centerX = shape.x + shape.width / 2;
      centerY = shape.y + shape.height / 2;
    }

    const textRectX = centerX - paddedWidth / 2;
    const textRectY = centerY - paddedHeight / 2;
    
    const textFill = shape.textFillColor || (shape.type === 'text' ? shape.fillColor : 'transparent');
    const textColor = shape.textColor || shape.strokeColor;

    // Draw background
    if(textFill && textFill !== 'transparent') {
      ctx.fillStyle = textFill;
      ctx.fillRect(textRectX, textRectY, paddedWidth, paddedHeight);
    }
    
    // Draw border for text background
    if(shape.textStrokeWidth > 0 && shape.textStrokeColor && shape.textStrokeColor !== 'transparent') {
      ctx.strokeStyle = shape.textStrokeColor;
      ctx.lineWidth = shape.textStrokeWidth;
      setLineDash(ctx, shape.textStrokeStyle);
      ctx.strokeRect(textRectX, textRectY, paddedWidth, paddedHeight);
    }

    // Draw the actual text on top
    ctx.fillStyle = textColor;
    lines.forEach((line, index) => {
        // Adjust Y for multiline text, centering the whole block
        const yPos = centerY + (index - (lines.length - 1) / 2) * (fontSize * lineHeight);
        ctx.fillText(line, centerX, yPos);
    });
  }

  ctx.restore(); // Restore the canvas state
}

/**
 * Calculates the positions of the four resize handles for a shape.
 * @param {Shape} shape - The shape to get handles for.
 * @returns {Record<"tl" | "tr" | "bl" | "br", Point>} An object mapping handle positions to points.
 */
function getResizeHandles(shape: Shape) {
    if (shape.type === 'text') {
      const { x, y, width, height } = shape;
      return {
        tl: { x: x - width/2, y: y-height/2 }, // Top-left
        tr: { x: x + width/2, y: y-height/2 }, // Top-right
        bl: { x: x - width/2, y: y+height/2 }, // Bottom-left
        br: { x: x + width/2, y: y+height/2 }, // Bottom-right
      };
    }
    return {
        tl: { x: shape.x, y: shape.y }, // Top-left
        tr: { x: shape.x + shape.width, y: shape.y }, // Top-right
        bl: { x: shape.x, y: shape.y + shape.height }, // Bottom-left
        br: { x: shape.x + shape.width, y: shape.y + shape.height }, // Bottom-right
    };
}

/**
 * Calculates the positions of the connector points for a shape.
 * @param {Shape} shape - The shape to get connector points for.
 * @returns {Point[]} An array of connector points.
 */
export function getConnectorPoints(shape: Shape): Point[] {
    const { x, y, width, height } = shape;
    // Special handling for circles (ellipse)
    if (shape.type === 'circle') {
        const cx = x + width / 2;
        const cy = y + height / 2;
        const rx = width / 2;
        const ry = height / 2;
        return [
            { x: cx, y: cy - ry }, // Top
            { x: cx + rx, y: cy }, // Right
            { x: cx, y: cy + ry }, // Bottom
            { x: cx - rx, y: cy }, // Left
        ];
    }
    // Special handling for triangles
    if (shape.type === 'triangle') {
        return [
            { x: x + width / 2, y: y }, // Top
            { x: x + width, y: y + height }, // Bottom-right
            { x: x, y: y + height }, // Bottom-left
        ]
    }
    // Default for rectangles/squares
    return [
        { x: x + width / 2, y: y },          // Top
        { x: x + width, y: y + height / 2 },  // Right
        { x: x + width / 2, y: y + height }, // Bottom
        { x: x, y: y + height / 2 },          // Left
    ];
}

/**
 * Draws the circular connector points on a shape.
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {Shape} shape - The shape to draw connectors on.
 */
export function drawConnectorPoints(ctx: CanvasRenderingContext2D, shape: Shape) {
    ctx.save();
    ctx.fillStyle = 'hsl(var(--accent))';
    const connectorPoints = getConnectorPoints(shape);
    connectorPoints.forEach(point => {
        ctx.beginPath();
        ctx.arc(point.x, point.y, 5, 0, 2 * Math.PI);
        ctx.fill();
    });
    ctx.restore();
}

/**
 * Draws the selection indicator around a shape.
 * This can be a bounding box with resize handles or handles on the endpoints of lines/arrows.
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {Shape} shape - The shape to draw the selection box for.
 */
export function drawSelectionBox(ctx: CanvasRenderingContext2D, shape: Shape) {
  ctx.save();
  ctx.strokeStyle = 'hsl(var(--primary))';
  ctx.fillStyle = 'hsl(var(--primary))';
  ctx.lineWidth = 1;
  
  // For arrows and lines, draw handles at the start and end points.
  if ((shape.type === 'arrow' || shape.type === 'line') && shape.points) {
      if (shape.points) {
        ctx.setLineDash([]);
        shape.points.forEach(p => {
            ctx.beginPath();
            ctx.arc(p.x, p.y, 6, 0, 2 * Math.PI);
            ctx.fill();
        });
      }
  // For all other shapes, draw a dashed bounding box with resize handles.
  } else {
    const padding = 4;
    ctx.setLineDash([4, 4]); // Dashed line style
    
    // For text, the x/y is the center, so we adjust the drawing.
    if(shape.type === 'text') {
      ctx.strokeRect(shape.x - shape.width/2 - padding, shape.y - shape.height/2 - padding, shape.width + padding*2, shape.height + padding*2);
    } else {
      ctx.strokeRect(shape.x - padding, shape.y - padding, shape.width + padding*2, shape.height + padding*2);
    }

    ctx.setLineDash([]);

    // Draw resize handles.
    const handles = getResizeHandles(shape);
    Object.values(handles).forEach(handle => {
      ctx.beginPath();
      ctx.arc(handle.x, handle.y, 5, 0, 2*Math.PI);
      ctx.fill();
    });
  }

  ctx.restore();
}

/**
 * Calculates the bounding box for a set of points (e.g., a freehand line).
 * @param {Point[]} points - The array of points.
 * @returns {{minX: number, minY: number, maxX: number, maxY: number}} The bounding box.
 */
export function getBoundingBox(points: Point[]) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const point of points) {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
    }
    return { minX, minY, maxX, maxY };
}

/**
 * Checks if a given point is inside or on the edge of a shape.
 * Used for shape selection and erasing.
 * @param {Point} p - The point to check.
 * @param {Shape} shape - The shape to check against.
 * @returns {boolean} True if the point is in the shape, false otherwise.
 */
export function isPointInShape(p: Point, shape: Shape): boolean {
    const padding = 5 + shape.strokeWidth; // Add padding for easier selection
    switch (shape.type) {
        case 'rectangle':
        case 'square':
            return (p.x >= shape.x - padding && p.x <= shape.x + shape.width + padding &&
                    p.y >= shape.y - padding && p.y <= shape.y + shape.height + padding);
        case 'text':
             return (p.x >= shape.x - shape.width/2 - padding && p.x <= shape.x + shape.width/2 + padding &&
                    p.y >= shape.y - shape.height/2 - padding && p.y <= shape.y + shape.height/2 + padding);
        case 'circle':
            const centerX = shape.x + shape.width / 2;
            const centerY = shape.y + shape.height / 2;
            const rx = shape.width / 2 + padding;
            const ry = shape.height / 2 + padding;
            // Use the equation for an ellipse to check if the point is inside.
            return (Math.pow(p.x - centerX, 2) / Math.pow(rx, 2) +
                    Math.pow(p.y - centerY, 2) / Math.pow(ry, 2)) <= 1;
        case 'triangle':
            // Use barycentric coordinates to check if the point is inside the triangle.
            const p1 = { x: shape.x + shape.width / 2, y: shape.y };
            const p2 = { x: shape.x + shape.width, y: shape.y + shape.height };
            const p3 = { x: shape.x, y: shape.y + shape.height };
            return isPointInTriangle(p, p1, p2, p3);
        case 'line':
        case 'arrow':
            if (!shape.points) return false;
            // Check the distance from the point to the line segment.
            const [start, end] = shape.points;
            const lenSq = Math.pow(end.x - start.x, 2) + Math.pow(end.y - start.y, 2);
            if (lenSq === 0) return Math.sqrt(Math.pow(p.x - start.x, 2) + Math.pow(p.y - start.y, 2)) < padding;
            let t = ((p.x - start.x) * (end.x - start.x) + (p.y - start.y) * (end.y - start.y)) / lenSq;
            t = Math.max(0, Math.min(1, t)); // Clamp t to the segment
            const projectionX = start.x + t * (end.x - start.x);
            const projectionY = start.y + t * (end.y - start.y);
            return Math.sqrt(Math.pow(p.x - projectionX, 2) + Math.pow(p.y - projectionY, 2)) < padding;
        case 'freehand':
            // For freehand, a simple bounding box check is sufficient for now.
            return (p.x >= shape.x - padding && p.x <= shape.x + shape.width + padding &&
                    p.y >= shape.y - padding && p.y <= shape.y + shape.height + padding);
        default:
            return false;
    }
}

/**
 * Helper function to check if a point is inside a triangle.
 * @param {Point} pt - The point to check.
 * @param {Point} v1 - Vertex 1 of the triangle.
 * @param {Point} v2 - Vertex 2 of the triangle.
 * @param {Point} v3 - Vertex 3 of the triangle.
 * @returns {boolean} True if the point is in the triangle.
 */
function isPointInTriangle(pt: Point, v1: Point, v2: Point, v3: Point): boolean {
    const d1 = sign(pt, v1, v2);
    const d2 = sign(pt, v2, v3);
    const d3 = sign(pt, v3, v1);
    const has_neg = (d1 < 0) || (d2 < 0) || (d3 < 0);
    const has_pos = (d1 > 0) || (d2 > 0) || (d3 > 0);
    return !(has_neg && has_pos);
}

/**
 * Helper function for `isPointInTriangle`.
 * @param {Point} p1 - Point 1.
 * @param {Point} p2 - Point 2.
 * @param {Point} p3 - Point 3.
 * @returns {number} The sign of the orientation.
 */
function sign(p1: Point, p2: Point, p3: Point): number {
    return (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
}
