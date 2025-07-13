'use client';
import { forwardRef, useLayoutEffect, useRef } from 'react';
import type { Shape, Tool, Point, DrawingSettings } from '@/lib/types';
import { v4 as uuidv4 } from 'uuid'; // We need to add this dependency

const DrawingCanvas = forwardRef<
  HTMLCanvasElement,
  {
    tool: Tool;
    shapes: Shape[];
    onShapesChange: (shapes: Shape[]) => void;
    selectedShapeId: string | null;
    onSelectShape: (id: string | null) => void;
    isDrawing: boolean;
    onSetIsDrawing: (isDrawing: boolean) => void;
    settings: DrawingSettings;
  }
>(({ tool, shapes, onShapesChange, selectedShapeId, onSelectShape, isDrawing, onSetIsDrawing, settings }, ref) => {
  const interactionRef = useRef<{
    action: 'none' | 'drawing' | 'selecting' | 'dragging' | 'resizing';
    startPoint: Point;
    shapeId: string | null;
    originalShape: Shape | null;
  }>({ action: 'none', startPoint: { x: 0, y: 0 }, shapeId: null, originalShape: null });
  
  // Use a layout effect to draw to the canvas
  useLayoutEffect(() => {
    const canvas = (ref as React.RefObject<HTMLCanvasElement>).current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    // Resize canvas to fit parent container
    const parent = canvas.parentElement;
    if (parent) {
      canvas.width = parent.clientWidth;
      canvas.height = parent.clientHeight;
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

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getMousePosition(e);
    interactionRef.current.startPoint = pos;

    if (tool === 'pencil') {
      onSetIsDrawing(true);
      interactionRef.current.action = 'drawing';
      const newShape: Shape = {
        id: uuidv4(),
        type: 'freehand',
        points: [pos],
        x: pos.x,
        y: pos.y,
        width: 0,
        height: 0,
        ...settings,
      };
      onShapesChange([...shapes, newShape]);
      onSelectShape(newShape.id);
    } else if (tool === 'select') {
      const clickedShape = findClickedShape(pos);
      onSelectShape(clickedShape ? clickedShape.id : null);
      if(clickedShape) {
        interactionRef.current.action = 'dragging';
        interactionRef.current.shapeId = clickedShape.id;
        interactionRef.current.originalShape = { ...clickedShape };
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getMousePosition(e);
    
    if (isDrawing && tool === 'pencil') {
      const currentShape = shapes[shapes.length - 1];
      if (currentShape && currentShape.type === 'freehand' && currentShape.points) {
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
        const newShapes = [...shapes.slice(0, -1), updatedShape];
        onShapesChange(newShapes);
      }
    } else if (interactionRef.current.action === 'dragging' && interactionRef.current.originalShape) {
        const { originalShape, startPoint } = interactionRef.current;
        const dx = pos.x - startPoint.x;
        const dy = pos.y - startPoint.y;
        
        const newX = originalShape.x + dx;
        const newY = originalShape.y + dy;

        const updatedShape = { ...originalShape, x: newX, y: newY };
        if (updatedShape.type === 'freehand' && updatedShape.points && originalShape.points) {
            updatedShape.points = originalShape.points.map(p => ({
                x: p.x + dx,
                y: p.y + dy
            }));
        }

        onShapesChange(shapes.map(s => s.id === originalShape.id ? updatedShape : s));
    }
  };

  const handleMouseUp = () => {
    onSetIsDrawing(false);
    interactionRef.current.action = 'none';
    interactionRef.current.shapeId = null;
    interactionRef.current.originalShape = null;
  };

  const findClickedShape = (pos: Point): Shape | null => {
    // Iterate in reverse to select the top-most shape
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (pos.x >= shape.x && pos.x <= shape.x + shape.width &&
          pos.y >= shape.y && pos.y <= shape.y + shape.height) {
        return shape;
      }
    }
    return null;
  };
  
  return (
    <canvas
      ref={ref}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      className="bg-card rounded-lg shadow-inner w-full h-full cursor-crosshair"
    />
  );
});

DrawingCanvas.displayName = 'DrawingCanvas';
export { DrawingCanvas };

function drawShape(ctx: CanvasRenderingContext2D, shape: Shape) {
  ctx.save();
  ctx.strokeStyle = shape.strokeColor;
  ctx.fillStyle = shape.fillColor;
  ctx.lineWidth = shape.strokeWidth;
  
  if (shape.type === 'freehand' && shape.points && shape.points.length > 0) {
    ctx.beginPath();
    ctx.moveTo(shape.points[0].x, shape.points[0].y);
    for (let i = 1; i < shape.points.length; i++) {
      ctx.lineTo(shape.points[i].x, shape.points[i].y);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  } else if (shape.type === 'refined' && shape.dataUrl) {
    const image = new Image();
    image.src = shape.dataUrl;
    if (image.complete) {
        ctx.drawImage(image, shape.x, shape.y, shape.width, shape.height);
    } else {
        image.onload = () => {
            ctx.drawImage(image, shape.x, shape.y, shape.width, shape.height);
        };
    }
  }

  ctx.restore();
}

function drawSelectionBox(ctx: CanvasRenderingContext2D, shape: Shape) {
  ctx.save();
  ctx.strokeStyle = 'hsl(var(--primary))';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.strokeRect(shape.x - 4, shape.y - 4, shape.width + 8, shape.height + 8);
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
