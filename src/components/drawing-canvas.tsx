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
    
    shapes.forEach(shape => drawShape(ctx, shape));
    
    const selectedShape = shapes.find(s => s.id === selectedShapeId);
    if (selectedShape) {
      drawSelectionBox(ctx, selectedShape);
    }
  }, [shapes, selectedShapeId, ref]);
  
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
    setTextInput({
      visible: true,
      x: shape.x,
      y: shape.y,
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
    } else if (tool === 'text') {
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
        if (updatedShape.points && originalShape.points) {
            updatedShape.points = originalShape.points.map(p => ({
                x: p.x + dx,
                y: p.y + dy
            }));
        }
        onShapesChange(shapes.map(s => s.id === originalShape.id ? updatedShape : s));

    } else if (interactionRef.current.action === 'erasing') {
        eraseShapesAt(pos);
    } else if (interactionRef.current.action === 'resizing' && interactionRef.current.originalShape) {
        const { originalShape, startPoint, resizeHandle } = interactionRef.current;
        if (!resizeHandle) return;

        let { x, y, width, height } = originalShape;
        const dx = pos.x - startPoint.x;
        const dy = pos.y - startPoint.y;

        if (resizeHandle.includes('l')) {
            x += dx;
            width -= dx;
        }
        if (resizeHandle.includes('r')) {
            width += dx;
        }
        if (resizeHandle.includes('t')) {
            y += dy;
            height -= dy;
        }
        if (resizeHandle.includes('b')) {
            height += dy;
        }
        
        // Prevent negative width/height
        if (width < 0) {
            x += width;
            width = Math.abs(width);
        }
        if (height < 0) {
            y += height;
            height = Math.abs(height);
        }
        
        const updatedShape = { ...originalShape, x, y, width, height };
        onShapesChange(shapes.map(s => (s.id === updatedShape.id ? updatedShape : s)));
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
      onShapesChange(prev => prev.filter(s => !shapesToErase.has(s.id)));
      onSelectShape(null);
    }
  }


  const handleMouseUp = () => {
    if (interactionRef.current.action === 'drawing' && selectedShapeId) {
        const shape = shapes.find(s => s.id === selectedShapeId);
        if (shape && (shape.type === 'freehand' || tool === 'refiner') && shape.points) {
            const { minX, minY, maxX, maxY } = getBoundingBox(shape.points);
            const updatedShape = { ...shape, x: minX, y: minY, width: maxX - minX, height: maxY - minY };
            onShapesChange(shapes.map(s => s.id === selectedShapeId ? updatedShape : s));

            if(tool === 'refiner') {
                onRefineShape(selectedShapeId);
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
        if (dist <= 8) { // 8px handle radius
            return handle;
        }
    }
    return null;
  }
  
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
      {textInput.visible && (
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
            width: shapes.find(s => s.id === textInput.shapeId)?.width,
            height: shapes.find(s => s.id === textInput.shapeId)?.height,
            border: 'none',
            background: 'transparent',
            textAlign: 'center',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            fontFamily: 'sans-serif',
            fontSize: '16px',
            lineHeight: '1.2',
            resize: 'none',
            overflow: 'hidden',
            color: shapes.find(s => s.id === textInput.shapeId)?.strokeColor
          }}
        />
      )}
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
        ctx.lineTo(tox - headlen * Math.cos(angle - Math.PI / 6), toy - headlen * Math.sin(angle - Math.PI / 6));
        ctx.moveTo(tox, toy);
        ctx.lineTo(tox - headlen * Math.cos(angle + Math.PI / 6), toy - headlen * Math.sin(angle + Math.PI / 6));
      }
      break;
    case 'text':
      // Text is now drawn as part of other shapes or as a standalone editable area
      break;
  }

  if (shape.type !== 'freehand' && shape.type !== 'text' && shape.type !== 'refiner') {
    if (shape.fillColor && shape.fillColor !== 'transparent') {
      ctx.fill();
    }
    if (shape.strokeColor && shape.strokeWidth > 0) {
      ctx.stroke();
    }
  }

  // Draw text inside the shape
  if (shape.text && shape.type !== 'text') {
    ctx.fillStyle = shape.strokeColor;
    ctx.font = '16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const centerX = shape.x + shape.width / 2;
    const centerY = shape.y + shape.height / 2;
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


function drawSelectionBox(ctx: CanvasRenderingContext2D, shape: Shape) {
  ctx.save();
  const padding = 4;
  ctx.strokeStyle = 'hsl(var(--primary))';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.strokeRect(shape.x - padding, shape.y - padding, shape.width + padding*2, shape.height + padding*2);
  
  // Draw resize handles
  ctx.setLineDash([]);
  ctx.fillStyle = 'hsl(var(--primary))';
  const handles = getResizeHandles(shape);
  Object.values(handles).forEach(handle => {
    ctx.beginPath();
    ctx.arc(handle.x, handle.y, 5, 0, 2*Math.PI);
    ctx.fill();
  });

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
    switch (shape.type) {
        case 'rectangle':
        case 'square':
        case 'text': // Treat text bounding box like a rectangle
            return (p.x >= shape.x && p.x <= shape.x + shape.width &&
                    p.y >= shape.y && p.y <= shape.y + shape.height);
        case 'circle':
            const centerX = shape.x + shape.width / 2;
            const centerY = shape.y + shape.height / 2;
            const rx = shape.width / 2;
            const ry = shape.height / 2;
            return (Math.pow(p.x - centerX, 2) / Math.pow(rx, 2) +
                    Math.pow(p.y - centerY, 2) / Math.pow(ry, 2)) <= 1;
        case 'triangle':
            const p1 = { x: shape.x + shape.width / 2, y: shape.y };
            const p2 = { x: shape.x + shape.width, y: shape.y + shape.height };
            const p3 = { x: shape.x, y: shape.y + shape.height };
            return isPointInTriangle(p, p1, p2, p3);
        case 'line':
        case 'arrow':
        case 'freehand':
            // Simple bounding box check for these for now
            return (p.x >= shape.x && p.x <= shape.x + shape.width &&
                    p.y >= shape.y && p.y <= shape.y + shape.height);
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
