'use client';
import { forwardRef, useLayoutEffect, useRef, useState, useEffect } from 'react';
import type { Shape, Tool, Point, DrawingSettings } from '@/lib/types';
import { v4 as uuidv4 } from 'uuid'; 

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
  }
>(({ tool, shapes, onShapesChange, selectedShapeId, onSelectShape, isDrawing, onSetIsDrawing, settings }, ref) => {
  const [textInput, setTextInput] = useState({ visible: false, x: 0, y: 0, value: '', shapeId: '' });
  const textInputRef = useRef<HTMLTextAreaElement>(null);

  const interactionRef = useRef<{
    action: 'none' | 'drawing' | 'selecting' | 'dragging' | 'resizing' | 'erasing';
    startPoint: Point;
    shapeId: string | null;
    originalShape: Shape | null;
  }>({ action: 'none', startPoint: { x: 0, y: 0 }, shapeId: null, originalShape: null });
  
  useEffect(() => {
    if (textInput.visible && textInputRef.current) {
      textInputRef.current.focus();
      textInputRef.current.select();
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

  const startTextEditing = (shape: Shape, initialText: string = 'Text') => {
    if (shape.type === 'text' || shape.parentId) { // It's a text shape itself or attached text
      setTextInput({
        visible: true,
        x: shape.x,
        y: shape.y,
        value: shape.text || '',
        shapeId: shape.id,
      });
    } else { // It's a geometric shape, add text to it
      const newTextShape: Shape = {
        id: uuidv4(),
        type: 'text',
        text: initialText,
        x: shape.x + shape.width / 2,
        y: shape.y + shape.height / 2,
        width: 0, height: 0, // Will be calculated
        ...settings,
        parentId: shape.id,
        fillColor: 'transparent' // Text should not obscure parent shape
      };
      onShapesChange(prev => [...prev, newTextShape]);
      setTextInput({
        visible: true,
        x: newTextShape.x,
        y: newTextShape.y,
        value: newTextShape.text || '',
        shapeId: newTextShape.id,
      });
    }
  }

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getMousePosition(e);
    interactionRef.current.startPoint = pos;
    onSetIsDrawing(true);

    if (tool === 'select') {
      const clickedShape = findClickedShape(pos);
      onSelectShape(clickedShape ? clickedShape.id : null);
      if(clickedShape) {
        interactionRef.current.action = 'dragging';
        interactionRef.current.shapeId = clickedShape.id;
        interactionRef.current.originalShape = { ...clickedShape };
      }
    } else if (tool === 'eraser') {
      interactionRef.current.action = 'erasing';
      eraseShapesAt(pos);
    } else if (tool === 'text') {
        const clickedShape = findClickedShape(pos);
        if (clickedShape && clickedShape.type !== 'text') {
           // Add text to an existing shape
           startTextEditing(clickedShape, 'Text');
        } else {
            // Create a new independent text shape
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
      const shapeType = tool === 'pencil' ? 'freehand' : tool;
      const newShape: Shape = {
        id: uuidv4(),
        type: shapeType,
        points: shapeType === 'freehand' ? [pos] : undefined,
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
        if (currentShape.type === 'freehand' && currentShape.points) {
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
             if (currentShape.type === 'line' || currentShape.type === 'arrow') {
                 updatedShape.points = [startPoint, pos];
             }
            onShapesChange(shapes.map(s => s.id === updatedShape.id ? updatedShape : s));
        }
      }
    } else if (interactionRef.current.action === 'dragging' && interactionRef.current.originalShape) {
        const { originalShape, startPoint } = interactionRef.current;
        const dx = pos.x - startPoint.x;
        const dy = pos.y - startPoint.y;
        
        const newX = originalShape.x + dx;
        const newY = originalShape.y + dy;

        const updatedShape = { ...originalShape, x: newX, y: newY };
        if (updatedShape.points && originalShape.points) {
            updatedShape.points = originalShape.points.map(p => ({
                x: p.x + dx,
                y: p.y + dy
            }));
        }
        
        // Drag associated text shape
        const associatedText = shapes.find(s => s.parentId === originalShape.id);
        if (associatedText) {
            const updatedText = { ...associatedText, x: associatedText.x + dx, y: associatedText.y + dy };
            onShapesChange(shapes.map(s => s.id === originalShape.id ? updatedShape : (s.id === updatedText.id ? updatedText : s)));
        } else {
            onShapesChange(shapes.map(s => s.id === originalShape.id ? updatedShape : s));
        }
    } else if (interactionRef.current.action === 'erasing') {
        eraseShapesAt(pos);
    }
  };
  
  const eraseShapesAt = (pos: Point) => {
    const shapesToErase = new Set<string>();
    shapes.forEach(shape => {
      if (pos.x >= shape.x && pos.x <= shape.x + shape.width &&
          pos.y >= shape.y && pos.y <= shape.y + shape.height) {
        shapesToErase.add(shape.id);
        // If we erase a parent, erase its text too
        const childText = shapes.find(s => s.parentId === shape.id);
        if (childText) {
          shapesToErase.add(childText.id);
        }
      }
    });

    if (shapesToErase.size > 0) {
      onShapesChange(prev => prev.filter(s => !shapesToErase.has(s.id)));
    }
  }


  const handleMouseUp = () => {
    if (interactionRef.current.action === 'drawing' && selectedShapeId) {
        const shape = shapes.find(s => s.id === selectedShapeId);
        if (shape && shape.type === 'freehand' && shape.points) {
            const { minX, minY, maxX, maxY } = getBoundingBox(shape.points);
            const updatedShape = { ...shape, x: minX, y: minY, width: maxX - minX, height: maxY - minY };
            onShapesChange(shapes.map(s => s.id === selectedShapeId ? updatedShape : s));
        }
    }
    onSetIsDrawing(false);
    interactionRef.current.action = 'none';
    interactionRef.current.shapeId = null;
    interactionRef.current.originalShape = null;
  };
  
  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getMousePosition(e);
    const clickedShape = findClickedShape(pos);
    if (clickedShape) {
      startTextEditing(clickedShape, clickedShape.text || 'Text');
    }
  };

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setTextInput({ ...textInput, value: e.target.value });
  };
  
  const finalizeText = () => {
    if (textInput.visible) {
        onShapesChange(prev => prev.map(s => {
            if (s.id === textInput.shapeId) {
                const canvas = (ref as React.RefObject<HTMLCanvasElement>).current;
                const ctx = canvas?.getContext('2d');
                if (ctx) {
                    ctx.font = '16px sans-serif';
                    const lines = textInput.value.split('\n');
                    const metrics = lines.map(line => ctx.measureText(line));
                    const width = Math.max(...metrics.map(m => m.width));
                    const height = lines.length * 20;

                    let newX = s.x;
                    let newY = s.y;
                    // Center the text block if it's attached to a parent
                    if (s.parentId) {
                        const parent = prev.find(p => p.id === s.parentId);
                        if (parent) {
                            newX = parent.x + (parent.width / 2) - (width / 2);
                            newY = parent.y + (parent.height / 2) - (height / 2);
                        }
                    }
                    
                    return { ...s, text: textInput.value, width, height, x: newX, y: newY };
                }
            }
            return s;
        }));
        setTextInput({ visible: false, x: 0, y: 0, value: '', shapeId: '' });
    }
  };
  
  const handleTextKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          finalizeText();
      }
  }

  const findClickedShape = (pos: Point): Shape | null => {
    // Check for text shapes first, as they might be on top
    const textShapes = shapes.filter(s => s.type === 'text');
    for (let i = textShapes.length - 1; i >= 0; i--) {
        const shape = textShapes[i];
        if (pos.x >= shape.x && pos.x <= shape.x + shape.width &&
            pos.y >= shape.y && pos.y <= shape.y + shape.height) {
            return shape;
        }
    }
    // Then check other shapes
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (shape.type === 'text') continue; // Already checked
      if (pos.x >= shape.x && pos.x <= shape.x + shape.width &&
          pos.y >= shape.y && pos.y <= shape.y + shape.height) {
        return shape;
      }
    }
    return null;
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
            border: '1px solid #ccc',
            background: 'white',
            zIndex: 100,
            fontFamily: 'sans-serif',
            fontSize: '16px',
            lineHeight: '20px',
            height: 'auto',
            minHeight: '20px',
            width: 'auto',
            minWidth: '100px',
            resize: 'none',
            overflow: 'hidden',
            whiteSpace: 'pre'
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
    case 'refined':
      if (shape.dataUrl) {
        const image = new Image();
        image.src = shape.dataUrl;
        const renderImage = () => {
            // IMPORTANT: Save context before complex operations
            ctx.save();
            
            // Apply fill color before drawing the (stroked) image
            if (shape.fillColor && shape.fillColor !== 'transparent') {
                ctx.fillStyle = shape.fillColor;
                ctx.fillRect(shape.x, shape.y, shape.width, shape.height);
            }
            // The AI generates a black-stroked image. We can tint it.
            // This is a simple tinting method.
            ctx.globalCompositeOperation = 'source-atop';
            ctx.drawImage(image, shape.x, shape.y, shape.width, shape.height);
            ctx.globalCompositeOperation = 'multiply';
            ctx.fillStyle = shape.strokeColor;
            ctx.fillRect(shape.x, shape.y, shape.width, shape.height);
            ctx.globalCompositeOperation = 'destination-in';
            ctx.drawImage(image, shape.x, shape.y, shape.width, shape.height);
            
            // IMPORTANT: Restore context to avoid breaking subsequent draws
            ctx.restore();
        }
        if (image.complete) {
            renderImage();
        } else {
            image.onload = renderImage;
        }
      }
      break;
    case 'rectangle':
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
      if (shape.points) {
        ctx.moveTo(shape.points[0].x, shape.points[0].y);
        ctx.lineTo(shape.points[1].x, shape.points[1].y);
      }
      break;
    case 'arrow':
      if (shape.points) {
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
      ctx.font = '16px sans-serif';
      ctx.fillStyle = shape.strokeColor; // Text color from stroke color
      if (shape.text) {
          const lines = shape.text.split('\n');
          lines.forEach((line, i) => {
              ctx.fillText(line, shape.x, shape.y + (i * 20));
          });
      }
      break;
  }

  if (shape.type !== 'freehand' && shape.type !== 'text' && shape.type !== 'refined') {
    if (shape.fillColor && shape.fillColor !== 'transparent') {
      ctx.fill();
    }
    if (shape.strokeColor && shape.strokeWidth > 0) {
      ctx.stroke();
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
