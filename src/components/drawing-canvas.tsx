
'use client';
import { forwardRef, useLayoutEffect, useRef, useState, useEffect } from 'react';
import type { Shape, Tool, Point, DrawingSettings } from '@/lib/types';
import { v4 as uuidv4 } from 'uuid'; 

type ResizeHandle = 'tl' | 'tr' | 'bl' | 'br';
type InteractionState = {
  action: 'none' | 'drawing' | 'selecting' | 'dragging' | 'resizing' | 'erasing';
  startPoint: Point;
  shapeId: string | null;
  originalShape: Shape | null;
  resizeHandle?: ResizeHandle;
  startConnectorIndex?: number;
};

const DrawingCanvas = forwardRef<
  HTMLCanvasElement,
  {
    tool: Tool;
    shapes: Shape[];
    onShapesChange: (shapes: Shape[] | ((prev: Shape[]) => Shape[])) => void;
    selectedShapeId: string | null;
    onSelectShape: (id: string | null) => void;
    isDrawing: boolean;
    onSetIsDrawing: (isDrawing: boolean) => void;
    settings: DrawingSettings;
    onRefineShape: (shapeId: string) => Promise<void>;
  }
>(({ tool, shapes, onShapesChange, selectedShapeId, onSelectShape, isDrawing, onSetIsDrawing, settings, onRefineShape }, ref) => {
  const [textInput, setTextInput] = useState({ visible: false, x: 0, y: 0, value: '', shapeId: '' });
  const textInputRef = useRef<HTMLTextAreaElement>(null);

  const interactionRef = useRef<InteractionState>({ 
    action: 'none', 
    startPoint: { x: 0, y: 0 }, 
    shapeId: null, 
    originalShape: null 
  });
  
  useEffect(() => {
    if (textInput.visible && textInputRef.current) {
      textInputRef.current.focus();
    }
  }, [textInput.visible]);
  
  useLayoutEffect(() => {
    const canvas = (ref as React.RefObject<HTMLCanvasElement>).current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    const parent = canvas.parentElement;
    if (parent) {
      const { clientWidth, clientHeight } = parent;
      if (canvas.width !== clientWidth || canvas.height !== clientHeight) {
        canvas.width = clientWidth;
        canvas.height = clientHeight;
      }
    }
    
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    const updatedShapes = updateConnectorPositions(shapes);
    if (JSON.stringify(updatedShapes) !== JSON.stringify(shapes)) {
        onShapesChange(updatedShapes);
    }
    
    updatedShapes.forEach(shape => drawShape(ctx, shape));

    if (tool === 'arrow') {
        updatedShapes.forEach(shape => {
            if (shape.type !== 'arrow' && shape.type !== 'line' && shape.type !== 'freehand') {
                drawConnectorPoints(ctx, shape);
            }
        });
    }
    
    const selectedShape = shapes.find(s => s.id === selectedShapeId);
    if (selectedShape && tool === 'select') {
      drawSelectionBox(ctx, selectedShape);
    }
  }, [shapes, selectedShapeId, ref, onShapesChange, tool]);
  
  const getMousePosition = (e: React.MouseEvent<HTMLCanvasElement>): Point => {
    const canvas = (ref as React.RefObject<HTMLCanvasElement>).current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const startTextEditing = (shape: Shape, initialText: string = '') => {
    let x, y;
     if (shape.type === 'text') {
        x = shape.x;
        y = shape.y;
    } else if (shape.points) { // Arrow or Line
        x = (shape.points[0].x + shape.points[1].x) / 2;
        y = (shape.points[0].y + shape.points[1].y) / 2;
    } else { // Other shapes
        x = shape.x + shape.width / 2;
        y = shape.y + shape.height / 2;
    }
    
    setTextInput({
        visible: true,
        x: x,
        y: y,
        value: shape.text || initialText,
        shapeId: shape.id,
    });
  }

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getMousePosition(e);
    interactionRef.current.startPoint = pos;
    onSetIsDrawing(true);
    
    if (tool === 'select') {
      const clickedHandle = findClickedResizeHandle(pos, shapes.find(s => s.id === selectedShapeId));
      if (clickedHandle) {
          interactionRef.current.action = 'resizing';
          interactionRef.current.shapeId = selectedShapeId;
          interactionRef.current.originalShape = shapes.find(s => s.id === selectedShapeId) || null;
          interactionRef.current.resizeHandle = clickedHandle;
          return;
      }

      const clickedShape = findClickedShape(pos);
      onSelectShape(clickedShape ? clickedShape.id : null);
      if(clickedShape) {
        interactionRef.current.action = 'dragging';
        interactionRef.current.shapeId = clickedShape.id;
        interactionRef.current.originalShape = { ...clickedShape };
      } else {
        interactionRef.current.action = 'selecting';
      }
    } else if (tool === 'eraser') {
      interactionRef.current.action = 'erasing';
      eraseShapesAt(pos);
    } else if (tool === 'arrow') {
        const { shape: startShape, connectorIndex } = findClickedConnectorPoint(pos, shapes);
        if (startShape && connectorIndex !== null) {
            interactionRef.current.action = 'drawing';
            const connectorPoint = getConnectorPoints(startShape)[connectorIndex];
            const newShape: Shape = {
                id: uuidv4(),
                type: 'arrow',
                points: [connectorPoint, pos],
                x: 0, y: 0, width: 100, height: 20, // Give some default size for text
                ...settings,
                startShapeId: startShape.id,
                startConnectorIndex: connectorIndex,
            };
            onShapesChange(prev => [...prev, newShape]);
            onSelectShape(newShape.id);
            return;
        }
    } else if (tool === 'text') {
        const clickedShape = findClickedShape(pos);
        if (clickedShape) {
            onSelectShape(clickedShape.id);
            startTextEditing(clickedShape, clickedShape.text || 'Text');
        } else {
            const newShape: Shape = {
                id: uuidv4(),
                type: 'text',
                text: 'Text',
                x: pos.x,
                y: pos.y,
                width: 100, 
                height: 20,
                ...settings
            };
            onShapesChange(prev => [...prev, newShape]);
            onSelectShape(newShape.id);
            startTextEditing(newShape, 'Text');
        }
        onSetIsDrawing(false);
    } else {
      interactionRef.current.action = 'drawing';
      const shapeType = (tool === 'pencil' || tool === 'refiner') ? 'freehand' : tool;
      const newShape: Shape = {
        id: uuidv4(),
        type: shapeType,
        points: (shapeType === 'freehand' || tool === 'refiner' || shapeType === 'line' || shapeType === 'arrow') ? [pos, pos] : undefined,
        x: pos.x,
        y: pos.y,
        width: 0,
        height: 0,
        ...settings,
      };
      onShapesChange(prev => [...prev, newShape]);
      onSelectShape(newShape.id);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const pos = getMousePosition(e);
    
    if (interactionRef.current.action === 'drawing') {
      const currentShape = shapes.find(s => s.id === selectedShapeId);
      if (currentShape) {
        if ((currentShape.type === 'freehand' || tool === 'refiner') && currentShape.points) {
            const updatedPoints = [...currentShape.points, pos];
            const { minX, minY, maxX, maxY } = getBoundingBox(updatedPoints);
            const updatedShape = {
              ...currentShape,
              points: updatedPoints,
              x: minX,
              y: minY,
              width: maxX - minX,
              height: maxY - minY,
            };
            onShapesChange(shapes.map(s => s.id === updatedShape.id ? updatedShape : s));
        } else if (currentShape.type === 'arrow' && currentShape.points && currentShape.startShapeId) {
             const { shape: endShape, connectorIndex: endConnectorIndex } = findClickedConnectorPoint(pos, shapes);
             const endPoint = (endShape && endConnectorIndex !== null) ? getConnectorPoints(endShape)[endConnectorIndex] : pos;
             const updatedShape = {
                 ...currentShape,
                 points: [currentShape.points[0], endPoint],
             };
             onShapesChange(shapes.map(s => s.id === selectedShapeId ? updatedShape : s));
        } else {
            const { startPoint } = interactionRef.current;
            const updatedShape = {
                ...currentShape,
                x: Math.min(pos.x, startPoint.x),
                y: Math.min(pos.y, startPoint.y),
                width: Math.abs(pos.x - startPoint.x),
                height: Math.abs(pos.y - startPoint.y),
            };
             if ((currentShape.type === 'line' || currentShape.type === 'arrow') && currentShape.points) {
                 updatedShape.points = [startPoint, pos];
             }
            onShapesChange(shapes.map(s => s.id === updatedShape.id ? updatedShape : s));
        }
      }
    } else if (interactionRef.current.action === 'dragging' && interactionRef.current.originalShape) {
        const { originalShape, startPoint } = interactionRef.current;
        const dx = pos.x - startPoint.x;
        const dy = pos.y - startPoint.y;
        
        let updatedShape = { ...originalShape, x: originalShape.x + dx, y: originalShape.y + dy };
        if (updatedShape.points && originalShape.points && !updatedShape.startShapeId) { // Don't drag points of connectors
            updatedShape.points = originalShape.points.map(p => ({
                x: p.x + dx,
                y: p.y + dy
            }));
        }
        onShapesChange(shapes.map(s => s.id === originalShape.id ? updatedShape : s));

    } else if (interactionRef.current.action === 'erasing') {
        eraseShapesAt(pos);
    } else if (interactionRef.current.action === 'resizing' && interactionRef.current.originalShape && selectedShapeId) {
        const { originalShape, resizeHandle } = interactionRef.current;
        if (!resizeHandle) return;

        let { x, y, width, height } = originalShape;

        if (resizeHandle.includes('l')) {
            const newX = pos.x;
            const newWidth = width + (x - newX);
            if (newWidth > 0) {
                x = newX;
                width = newWidth;
            }
        }
        if (resizeHandle.includes('r')) {
            const newWidth = pos.x - x;
            if (newWidth > 0) {
                width = newWidth;
            }
        }
        if (resizeHandle.includes('t')) {
            const newY = pos.y;
            const newHeight = height + (y - newY);
            if (newHeight > 0) {
                y = newY;
                height = newHeight;
            }
        }
        if (resizeHandle.includes('b')) {
           const newHeight = pos.y - y;
            if (newHeight > 0) {
                height = newHeight;
            }
        }
        
        const updatedShape = { ...originalShape, x, y, width, height };
        onShapesChange(shapes.map(s => (s.id === selectedShapeId ? updatedShape : s)));
    }
  };
  
  const eraseShapesAt = (pos: Point) => {
    const shapesToErase = new Set<string>();
    shapes.forEach(shape => {
        if (isPointInShape(pos, shape)) {
             shapesToErase.add(shape.id);
        }
    });

    if (shapesToErase.size > 0) {
      onShapesChange(prev => prev.filter(s => !shapesToErase.has(s.id) && s.startShapeId !== Array.from(shapesToErase)[0] && s.endShapeId !== Array.from(shapesToErase)[0]));
      onSelectShape(null);
    }
  }


  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getMousePosition(e);
    if (interactionRef.current.action === 'drawing' && selectedShapeId) {
        const shape = shapes.find(s => s.id === selectedShapeId);
        if (shape) {
            if ((shape.type === 'freehand' || tool === 'refiner') && shape.points) {
                const { minX, minY, maxX, maxY } = getBoundingBox(shape.points);
                const updatedShape = { ...shape, x: minX, y: minY, width: maxX - minX, height: maxY - minY };
                onShapesChange(shapes.map(s => s.id === selectedShapeId ? updatedShape : s));

                if(tool === 'refiner') {
                    onRefineShape(selectedShapeId);
                }
            } else if (shape.type === 'arrow' && shape.startShapeId) {
                const { shape: endShape, connectorIndex: endConnectorIndex } = findClickedConnectorPoint(pos, shapes);
                if (endShape && endConnectorIndex !== null) {
                    const finalShape = { ...shape, endShapeId: endShape.id, endConnectorIndex };
                    onShapesChange(shapes.map(s => s.id === selectedShapeId ? finalShape : s));
                } else {
                    // Arrow doesn't end on a connector, remove it
                    onShapesChange(shapes.filter(s => s.id !== selectedShapeId));
                }
            }
        }
    }
    onSetIsDrawing(false);
    interactionRef.current.action = 'none';
    interactionRef.current.shapeId = null;
    interactionRef.current.originalShape = null;
    interactionRef.current.resizeHandle = undefined;
  };
  
  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getMousePosition(e);
    const clickedShape = findClickedShape(pos);
    if (clickedShape) {
      onSelectShape(clickedShape.id);
      startTextEditing(clickedShape, clickedShape.text || 'Text');
    }
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const { shapeId } = textInput;
    
    onShapesChange(prev => prev.map(s => (s.id === shapeId ? { ...s, text: e.target.value } : s)));
    setTextInput({ ...textInput, value: e.target.value });
  };
  
  const finalizeText = () => {
    setTextInput({ visible: false, x: 0, y: 0, value: '', shapeId: '' });
  };
  
  const handleTextKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          finalizeText();
      }
      if (e.key === 'Escape') {
          finalizeText();
      }
  }

  const findClickedShape = (pos: Point): Shape | null => {
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (isPointInShape(pos, shape)) {
        return shape;
      }
    }
    return null;
  };

  const findClickedResizeHandle = (pos: Point, shape: Shape | null | undefined): ResizeHandle | null => {
    if (!shape) return null;
    const handles = getResizeHandles(shape);
    for (const handle of Object.keys(handles) as ResizeHandle[]) {
        const handlePos = handles[handle];
        const dist = Math.sqrt(Math.pow(pos.x - handlePos.x, 2) + Math.pow(pos.y - handlePos.y, 2));
        if (dist <= 8) { 
            return handle;
        }
    }
    return null;
  }

  const findClickedConnectorPoint = (pos: Point, allShapes: Shape[]): { shape: Shape | null; connectorIndex: number | null } => {
    for (const shape of allShapes) {
        if (shape.type === 'arrow' || shape.type === 'line' || shape.type === 'freehand') continue;
        const connectorPoints = getConnectorPoints(shape);
        for (let i = 0; i < connectorPoints.length; i++) {
            const point = connectorPoints[i];
            const dist = Math.sqrt(Math.pow(pos.x - point.x, 2) + Math.pow(pos.y - point.y, 2));
            if (dist <= 8) { // 8px handle radius
                return { shape, connectorIndex: i };
            }
        }
    }
    return { shape: null, connectorIndex: null };
};

  const updateConnectorPositions = (currentShapes: Shape[]): Shape[] => {
    let changed = false;
    const updatedShapes = currentShapes.map(shape => {
      if (shape.type === 'arrow' && shape.startShapeId && shape.endShapeId && shape.points) {
        const startShape = currentShapes.find(s => s.id === shape.startShapeId);
        const endShape = currentShapes.find(s => s.id === shape.endShapeId);

        if (startShape && endShape && shape.startConnectorIndex !== undefined && shape.endConnectorIndex !== undefined) {
          const startPoint = getConnectorPoints(startShape)[shape.startConnectorIndex];
          const endPoint = getConnectorPoints(endShape)[shape.endConnectorIndex];
          
          if (!pointsAreEqual(shape.points[0], startPoint) || !pointsAreEqual(shape.points[1], endPoint)) {
            changed = true;
            return { ...shape, points: [startPoint, endPoint] };
          }
        }
      }
      return shape;
    });
    return changed ? updatedShapes : currentShapes;
  };
  
  return (
    <div className="relative w-full h-full">
      <canvas
        ref={ref}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        onDoubleClick={handleDoubleClick}
        className="bg-card rounded-lg shadow-inner w-full h-full"
        style={{ cursor: tool === 'eraser' ? 'cell' : tool === 'select' ? 'default' : 'crosshair' }}
      />
      {textInput.visible && (() => {
        const editingShape = shapes.find(s => s.id === textInput.shapeId);
        const height = editingShape?.height || 20;
        const fontSize = 16; // From inline style
        const lineHeight = 1.2; // From inline style
        const paddingTop = (height - (fontSize * lineHeight)) / 2;

        return (
          <textarea
            ref={textInputRef}
            value={textInput.value}
            onChange={handleTextChange}
            onBlur={finalizeText}
            onKeyDown={handleTextKeyDown}
            style={{
              position: 'absolute',
              left: textInput.x,
              top: textInput.y,
              transform: 'translate(-50%, -50%)',
              width: editingShape?.width || 100,
              height: height,
              paddingTop: `${paddingTop}px`,
              border: '1px dotted hsl(var(--primary))',
              background: 'hsl(var(--background))',
              textAlign: 'center',
              zIndex: 100,
              fontFamily: 'sans-serif',
              fontSize: `${fontSize}px`,
              lineHeight: lineHeight,
              resize: 'none',
              overflow: 'hidden',
              color: editingShape?.strokeColor || '#000000'
            }}
          />
        )
      })()}
    </div>
  );
});

DrawingCanvas.displayName = 'DrawingCanvas';
export { DrawingCanvas };

function drawShape(ctx: CanvasRenderingContext2D, shape: Shape) {
  ctx.save();
  ctx.strokeStyle = shape.strokeColor;
  ctx.fillStyle = shape.fillColor;
  ctx.lineWidth = shape.strokeWidth;
  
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
        const headlen = Math.max(10, shape.strokeWidth * 3);
        const dx = tox - fromx;
        const dy = toy - fromy;
        const angle = Math.atan2(dy, dx);
        ctx.moveTo(fromx, fromy);
        ctx.lineTo(tox, toy);
        ctx.stroke(); // Stroke the line first
        ctx.beginPath(); // Start a new path for the arrowhead
        ctx.moveTo(tox, toy);
        ctx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(tox, toy);
        ctx.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
        ctx.stroke();
      }
      break;
    case 'text':
      break;
  }

  if (shape.type !== 'freehand' && shape.type !== 'text' && shape.type !== 'refiner' && shape.type !== 'line' && shape.type !== 'arrow') {
    if (shape.fillColor && shape.fillColor !== 'transparent') {
      ctx.fill();
    }
    if (shape.strokeColor && shape.strokeWidth > 0) {
      ctx.stroke();
    }
  }

  if (shape.text) {
    ctx.fillStyle = shape.strokeColor;
    ctx.font = '16px sans-serif';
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
    
    ctx.fillText(shape.text, centerX, centerY);
  }

  ctx.restore();
}

function getResizeHandles(shape: Shape) {
    return {
        tl: { x: shape.x, y: shape.y },
        tr: { x: shape.x + shape.width, y: shape.y },
        bl: { x: shape.x, y: shape.y + shape.height },
        br: { x: shape.x + shape.width, y: shape.y + shape.height },
    };
}

function getConnectorPoints(shape: Shape): Point[] {
    const { x, y, width, height } = shape;
    // For circle, adjust to bounding box of the ellipse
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
    if (shape.type === 'triangle') {
        return [
            { x: x + width / 2, y: y }, // Top
            { x: x + width, y: y + height }, // Bottom-right
            { x: x, y: y + height }, // Bottom-left
        ]
    }
    return [
        { x: x + width / 2, y: y },          // Top
        { x: x + width, y: y + height / 2 },  // Right
        { x: x + width / 2, y: y + height }, // Bottom
        { x: x, y: y + height / 2 },          // Left
    ];
}

function drawConnectorPoints(ctx: CanvasRenderingContext2D, shape: Shape) {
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

function drawSelectionBox(ctx: CanvasRenderingContext2D, shape: Shape) {
  ctx.save();
  ctx.strokeStyle = 'hsl(var(--primary))';
  ctx.fillStyle = 'hsl(var(--primary))';
  ctx.lineWidth = 1;
  
  if (shape.type === 'arrow' || shape.type === 'line') {
      if (shape.points) {
        ctx.setLineDash([]);
        // Draw circles at the start and end points for arrows/lines
        shape.points.forEach(p => {
            ctx.beginPath();
            ctx.arc(p.x, p.y, 6, 0, 2 * Math.PI);
            ctx.fill();
        });
      }
  } else {
    // For all other shapes, draw bounding box, resize handles, and connector points
    const padding = 4;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(shape.x - padding, shape.y - padding, shape.width + padding*2, shape.height + padding*2);
    ctx.setLineDash([]);

    // Draw resize handles
    const handles = getResizeHandles(shape);
    Object.values(handles).forEach(handle => {
      ctx.beginPath();
      ctx.arc(handle.x, handle.y, 5, 0, 2*Math.PI);
      ctx.fill();
    });

    drawConnectorPoints(ctx, shape);
  }

  ctx.restore();
}

function getBoundingBox(points: Point[]) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const point of points) {
        minX = Math.min(minX, point.x);
        minY = Math.min(minY, point.y);
        maxX = Math.max(maxX, point.x);
        maxY = Math.max(maxY, point.y);
    }
    return { minX, minY, maxX, maxY };
}

function isPointInShape(p: Point, shape: Shape): boolean {
    const padding = 5 + shape.strokeWidth; // Add padding for easier selection
    switch (shape.type) {
        case 'rectangle':
        case 'square':
        case 'text':
            return (p.x >= shape.x - padding && p.x <= shape.x + shape.width + padding &&
                    p.y >= shape.y - padding && p.y <= shape.y + shape.height + padding);
        case 'circle':
            const centerX = shape.x + shape.width / 2;
            const centerY = shape.y + shape.height / 2;
            const rx = shape.width / 2 + padding;
            const ry = shape.height / 2 + padding;
            return (Math.pow(p.x - centerX, 2) / Math.pow(rx, 2) +
                    Math.pow(p.y - centerY, 2) / Math.pow(ry, 2)) <= 1;
        case 'triangle':
            const p1 = { x: shape.x + shape.width / 2, y: shape.y };
            const p2 = { x: shape.x + shape.width, y: shape.y + shape.height };
            const p3 = { x: shape.x, y: shape.y + shape.height };
            return isPointInTriangle(p, p1, p2, p3);
        case 'line':
        case 'arrow':
            if (!shape.points) return false;
            // Check distance from point to line segment
            const [start, end] = shape.points;
            const lenSq = Math.pow(end.x - start.x, 2) + Math.pow(end.y - start.y, 2);
            if (lenSq === 0) return Math.sqrt(Math.pow(p.x - start.x, 2) + Math.pow(p.y - start.y, 2)) < padding;
            let t = ((p.x - start.x) * (end.x - start.x) + (p.y - start.y) * (end.y - start.y)) / lenSq;
            t = Math.max(0, Math.min(1, t));
            const projectionX = start.x + t * (end.x - start.x);
            const projectionY = start.y + t * (end.y - start.y);
            return Math.sqrt(Math.pow(p.x - projectionX, 2) + Math.pow(p.y - projectionY, 2)) < padding;
        case 'freehand':
            // Simple bounding box check
            return (p.x >= shape.x - padding && p.x <= shape.x + shape.width + padding &&
                    p.y >= shape.y - padding && p.y <= shape.y + shape.height + padding);
        default:
            return false;
    }
}

function isPointInTriangle(pt: Point, v1: Point, v2: Point, v3: Point): boolean {
    const d1 = sign(pt, v1, v2);
    const d2 = sign(pt, v2, v3);
    const d3 = sign(pt, v3, v1);
    const has_neg = (d1 < 0) || (d2 < 0) || (d3 < 0);
    const has_pos = (d1 > 0) || (d2 > 0) || (d3 > 0);
    return !(has_neg && has_pos);
}

function sign(p1: Point, p2: Point, p3: Point): number {
    return (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
}

const pointsAreEqual = (p1: Point, p2: Point) => p1.x === p2.x && p1.y === p2.y;

    
    
