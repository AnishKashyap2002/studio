
'use client';
import { forwardRef, useLayoutEffect, useRef, useState, useEffect } from 'react';
import type { Shape, Tool, Point, DrawingSettings } from '@/lib/types';
import { v4 as uuidv4 } from 'uuid'; 
import { useDrawing } from '@/context/drawing-context';
import { drawShape, drawSelectionBox, drawConnectorPoints, getBoundingBox as getPointsBoundingBox, isPointInShape, getConnectorPoints, measureText } from '@/lib/canvas-drawing';

/**
 * Type definition for the handles used for resizing shapes.
 */
type ResizeHandle = 'tl' | 'tr' | 'bl' | 'br';

/**
 * Represents the state of the user's interaction with the canvas.
 * This acts as a state machine for mouse events.
 */
type InteractionState = {
  action: 'none' | 'drawing' | 'selecting' | 'dragging' | 'resizing' | 'erasing';
  startPoint: Point;
  shapeId: string | null;
  originalShape: Shape | null; // A copy of the shape at the start of an interaction (drag/resize)
  resizeHandle?: ResizeHandle; // The specific resize handle being dragged
  startConnectorIndex?: number; // The index of the connector point where an arrow starts
};

/**
 * The core component for all drawing operations. It handles user input (mouse events),
 * manages the drawing/interaction state, and renders all shapes to the canvas.
 */
const DrawingCanvas = forwardRef<HTMLCanvasElement, {}>((props, ref) => {
  const {
    tool,
    shapes,
    onShapesChange,
    selectedShapeId,
    onSelectShape,
    isDrawing,
    onSetIsDrawing,
    settings,
    onRefineShape,
    onTextEditStart,
    onTextEditEnd,
    isTextEditing,
    setIsTextEditing,
  } = useDrawing();
  
  // State for the text input box when editing text on a shape.
  const [textInput, setTextInput] = useState({ visible: false, x: 0, y: 0, value: '', shapeId: '', width: 0, height: 0 });
  const textInputRef = useRef<HTMLTextAreaElement>(null);

  // A ref to hold the current interaction state, avoiding re-renders on state change.
  const interactionRef = useRef<InteractionState>({ 
    action: 'none', 
    startPoint: { x: 0, y: 0 }, 
    shapeId: null, 
    originalShape: null 
  });
  
  // Focus the text input when it becomes visible.
  useEffect(() => {
    if (textInput.visible && textInputRef.current) {
      textInputRef.current.focus();
      textInputRef.current.select();
      onTextEditStart();
    } else if (!textInput.visible) {
      onTextEditEnd();
    }
  }, [textInput.visible, onTextEditStart, onTextEditEnd]);


  
  /**
   * The main drawing effect. It runs whenever shapes, selection, or the canvas ref changes.
   * It clears and redraws the entire canvas.
   */
  useLayoutEffect(() => {
    const canvas = (ref as React.RefObject<HTMLCanvasElement>).current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    
    // Resize the canvas to fit its parent container if necessary.
    const parent = canvas.parentElement;
    if (parent) {
      const { clientWidth, clientHeight } = parent;
      if (canvas.width !== clientWidth || canvas.height !== clientHeight) {
        canvas.width = clientWidth;
        canvas.height = clientHeight;
      }
    }
    
    // Clear the canvas before redrawing.
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Update the positions of any "sticky" connector arrows.
    const updatedShapes = updateConnectorPositions(shapes);
    if (JSON.stringify(updatedShapes) !== JSON.stringify(shapes)) {
        onShapesChange(updatedShapes);
    }
    
    // Draw each shape.
    updatedShapes.forEach(shape => {
      // While editing text, don't draw the original text of the shape being edited.
      const isEditingThisShape = textInput.visible && textInput.shapeId === shape.id;
      drawShape(ctx, shape, isEditingThisShape);
    });

    // If the arrow tool is active, draw connector points on all valid shapes.
    if (tool === 'arrow') {
        updatedShapes.forEach(shape => {
            if (shape.type !== 'arrow' && shape.type !== 'line' && shape.type !== 'freehand') {
                drawConnectorPoints(ctx, shape);
            }
        });
    }
    
    // If a shape is selected, draw its selection box/handles.
    const selectedShape = shapes.find(s => s.id === selectedShapeId);
    if (selectedShape && tool === 'select' && !isTextEditing) {
      drawSelectionBox(ctx, selectedShape);
    }
  }, [shapes, selectedShapeId, ref, onShapesChange, tool, textInput, isTextEditing]);
  
  /**
   * Gets the mouse position relative to the canvas.
   * @param {React.MouseEvent<HTMLCanvasElement>} e - The mouse event.
   * @returns {Point} The position of the mouse relative to the canvas.
   */
  const getMousePosition = (e: React.MouseEvent<HTMLCanvasElement>): Point => {
    const canvas = (ref as React.RefObject<HTMLCanvasElement>).current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  /**
   * Activates the text editing UI for a given shape.
   * @param {Shape} shape - The shape to add/edit text on.
   * @param {string} [initialText=''] - The initial text to populate the input with.
   */
  const startTextEditing = (shape: Shape, initialText: string = '') => {
    let x, y;
    // Calculate the center point for the text input.
     if (shape.type === 'text') {
        x = shape.x;
        y = shape.y;
    } else if (shape.points) { // Arrow or Line
        x = (shape.points[0].x + shape.points[1].x) / 2;
        y = (shape.points[0].y + shape.points[1].y) / 2;
    } else { // Other shapes (rectangle, circle, etc.)
        x = shape.x + shape.width / 2;
        y = shape.y + shape.height / 2;
    }
    
    const canvas = (ref as React.RefObject<HTMLCanvasElement>).current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Pre-calculate the dimensions for the textarea
    const { paddedWidth, paddedHeight } = measureText(ctx, shape);

    setTextInput({
        visible: true,
        x: x,
        y: y,
        value: shape.text || initialText,
        shapeId: shape.id,
        width: paddedWidth,
        height: paddedHeight,
    });
    setIsTextEditing(true);
  }

  /**
   * Handles the mouse down event to initiate an interaction.
   * This function sets the initial state for drawing, dragging, resizing, etc.
   * @param {React.MouseEvent<HTMLCanvasElement>} e - The mouse down event.
   */
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (textInput.visible) {
      // If clicking outside the textarea, finalize editing.
      // This logic can be improved by checking if the click was outside textInputRef.current
      finalizeText();
      return;
    }
    const pos = getMousePosition(e);
    interactionRef.current.startPoint = pos;
    onSetIsDrawing(true);
    
    // --- Select Tool Logic ---
    if (tool === 'select') {
      const clickedHandle = findClickedResizeHandle(pos, shapes.find(s => s.id === selectedShapeId));
      if (clickedHandle) {
          // Start resizing if a handle is clicked.
          interactionRef.current.action = 'resizing';
          interactionRef.current.shapeId = selectedShapeId;
          interactionRef.current.originalShape = shapes.find(s => s.id === selectedShapeId) || null;
          interactionRef.current.resizeHandle = clickedHandle;
          return;
      }

      const clickedShape = findClickedShape(pos);
      onSelectShape(clickedShape ? clickedShape.id : null);
      if(clickedShape) {
        // Start dragging if a shape is clicked.
        interactionRef.current.action = 'dragging';
        interactionRef.current.shapeId = clickedShape.id;
        interactionRef.current.originalShape = { ...clickedShape };
      } else {
        // Start a selection box if empty space is clicked. (Future feature)
        interactionRef.current.action = 'selecting';
      }
    // --- Eraser Tool Logic ---
    } else if (tool === 'eraser') {
      interactionRef.current.action = 'erasing';
      eraseShapesAt(pos); // Erase on click as well as drag
    // --- Arrow Tool Logic ---
    } else if (tool === 'arrow') {
        const { shape: startShape, connectorIndex } = findClickedConnectorPoint(pos, shapes);
        if (startShape && connectorIndex !== null) {
            // Start drawing a new arrow from a connector point.
            interactionRef.current.action = 'drawing';
            const connectorPoint = getConnectorPoints(startShape)[connectorIndex];
            const newShape: Shape = {
                id: uuidv4(),
                type: 'arrow',
                points: [connectorPoint, pos], // Start and end points
                x: 0, y: 0, width: 100, height: 20, // Default size for text box
                ...settings,
                startShapeId: startShape.id,
                startConnectorIndex: connectorIndex,
            };
            onShapesChange(prev => [...prev, newShape]);
            onSelectShape(newShape.id);
            return;
        }
    // --- Text Tool Logic ---
    } else if (tool === 'text') {
        const clickedShape = findClickedShape(pos);
        if (clickedShape) {
            // Edit text on an existing shape.
            onSelectShape(clickedShape.id);
            startTextEditing(clickedShape, clickedShape.text || 'Text');
        } else {
            // Create a new independent text shape.
            const newShape: Shape = {
                id: uuidv4(),
                type: 'text',
                text: 'Text',
                x: pos.x,
                y: pos.y,
                width: 100, 
                height: 20,
                strokeColor: 'transparent',
                fillColor: 'transparent',
                strokeWidth: 0,
                strokeStyle: 'solid',
                textColor: settings.textColor,
                textFillColor: settings.textFillColor,
                textStrokeColor: settings.textStrokeColor,
                textStrokeWidth: settings.textStrokeWidth,
                textStrokeStyle: settings.textStrokeStyle,
            };
            onShapesChange(prev => [...prev, newShape]);
            onSelectShape(newShape.id);
            startTextEditing(newShape, 'Text');
        }
        onSetIsDrawing(false); // Text action is instantaneous
    // --- Other Drawing Tools Logic ---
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

  /**
   * Handles the mouse move event, which updates the state during an interaction.
   * @param {React.MouseEvent<HTMLCanvasElement>} e - The mouse move event.
   */
  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const pos = getMousePosition(e);
    
    // Update shape while drawing
    if (interactionRef.current.action === 'drawing') {
      const currentShape = shapes.find(s => s.id === selectedShapeId);
      if (currentShape) {
        if ((currentShape.type === 'freehand' || tool === 'refiner') && currentShape.points) {
            // Add points to a freehand line and update its bounding box.
            const updatedPoints = [...currentShape.points, pos];
            const { minX, minY, maxX, maxY } = getPointsBoundingBox(updatedPoints);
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
             // Update the end point of a connector arrow, snapping to other connectors if close.
             const { shape: endShape, connectorIndex: endConnectorIndex } = findClickedConnectorPoint(pos, shapes);
             const endPoint = (endShape && endConnectorIndex !== null) ? getConnectorPoints(endShape)[endConnectorIndex] : pos;
             const updatedShape = {
                 ...currentShape,
                 points: [currentShape.points[0], endPoint],
             };
             onShapesChange(shapes.map(s => s.id === selectedShapeId ? updatedShape : s));
        } else {
            // Update the dimensions of a geometric shape being drawn.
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
    // Update shape position while dragging
    } else if (interactionRef.current.action === 'dragging' && interactionRef.current.originalShape) {
        const { originalShape, startPoint } = interactionRef.current;
        const dx = pos.x - startPoint.x;
        const dy = pos.y - startPoint.y;
        
        let updatedShape = { ...originalShape, x: originalShape.x + dx, y: originalShape.y + dy };
        // If the shape has points (like a freehand line), move all its points.
        if (updatedShape.points && originalShape.points && !updatedShape.startShapeId) { // Don't drag points of connectors
            updatedShape.points = originalShape.points.map(p => ({
                x: p.x + dx,
                y: p.y + dy
            }));
        }
        onShapesChange(shapes.map(s => s.id === originalShape.id ? updatedShape : s));

    // Erase shapes while dragging the eraser
    } else if (interactionRef.current.action === 'erasing') {
        eraseShapesAt(pos);
    // Update shape dimensions while resizing
    } else if (interactionRef.current.action === 'resizing' && interactionRef.current.originalShape && selectedShapeId) {
        const { originalShape, resizeHandle } = interactionRef.current;
        if (!resizeHandle) return;

        let { x, y, width, height } = originalShape;

        // Adjust dimensions based on which handle is being dragged.
        if (resizeHandle.includes('l')) { // Left handle
            const newX = pos.x;
            const newWidth = width + (x - newX);
            if (newWidth > 0) { // Prevent inverting the shape
                x = newX;
                width = newWidth;
            }
        }
        if (resizeHandle.includes('r')) { // Right handle
            const newWidth = pos.x - x;
            if (newWidth > 0) {
                width = newWidth;
            }
        }
        if (resizeHandle.includes('t')) { // Top handle
            const newY = pos.y;
            const newHeight = height + (y - newY);
            if (newHeight > 0) {
                y = newY;
                height = newHeight;
            }
        }
        if (resizeHandle.includes('b')) { // Bottom handle
           const newHeight = pos.y - y;
            if (newHeight > 0) {
                height = newHeight;
            }
        }
        
        const updatedShape = { ...originalShape, x, y, width, height };
        onShapesChange(shapes.map(s => (s.id === selectedShapeId ? updatedShape : s)));
    }
  };
  
  /**
   * Erases any shapes located at a given point.
   * @param {Point} pos - The point on the canvas to erase at.
   */
  const eraseShapesAt = (pos: Point) => {
    const shapesToErase = new Set<string>();
    shapes.forEach(shape => {
        if (isPointInShape(pos, shape)) {
             shapesToErase.add(shape.id);
        }
    });

    if (shapesToErase.size > 0) {
      // Filter out the erased shapes and any arrows connected to them.
      onShapesChange(prev => prev.filter(s => !shapesToErase.has(s.id) && s.startShapeId !== Array.from(shapesToErase)[0] && s.endShapeId !== Array.from(shapesToErase)[0]));
      onSelectShape(null);
    }
  }


  /**
   * Handles the mouse up event, finalizing an interaction.
   * @param {React.MouseEvent<HTMLCanvasElement>} e - The mouse up event.
   */
  const handleMouseUp = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getMousePosition(e);
    if (interactionRef.current.action === 'drawing' && selectedShapeId) {
        const shape = shapes.find(s => s.id === selectedShapeId);
        if (shape) {
            // Finalize freehand drawing bounding box.
            if ((shape.type === 'freehand' || tool === 'refiner') && shape.points) {
                const { minX, minY, maxX, maxY } = getPointsBoundingBox(shape.points);
                const updatedShape = { ...shape, x: minX, y: minY, width: maxX - minX, height: maxY - minY };
                onShapesChange(shapes.map(s => s.id === selectedShapeId ? updatedShape : s));

                // If using the refiner tool, trigger the AI prediction.
                if(tool === 'refiner') {
                    onRefineShape(selectedShapeId);
                }
            // Finalize a connector arrow.
            } else if (shape.type === 'arrow' && shape.startShapeId) {
                const { shape: endShape, connectorIndex: endConnectorIndex } = findClickedConnectorPoint(pos, shapes);
                if (endShape && endConnectorIndex !== null) {
                    // "Stick" the arrow to the end shape's connector point.
                    const finalShape = { ...shape, endShapeId: endShape.id, endConnectorIndex };
                    onShapesChange(shapes.map(s => s.id === selectedShapeId ? finalShape : s));
                } else {
                    // If the arrow doesn't end on a connector, remove it.
                    onShapesChange(shapes.filter(s => s.id !== selectedShapeId));
                }
            }
        }
    }
    // Reset interaction state.
    onSetIsDrawing(false);
    interactionRef.current.action = 'none';
    interactionRef.current.shapeId = null;
    interactionRef.current.originalShape = null;
    interactionRef.current.resizeHandle = undefined;
  };
  
  /**
   * Handles double-click events to start text editing on a shape.
   * @param {React.MouseEvent<HTMLCanvasElement>} e - The double click event.
   */
  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const pos = getMousePosition(e);
    const clickedShape = findClickedShape(pos);
    if (clickedShape) {
      onSelectShape(clickedShape.id);
      startTextEditing(clickedShape, clickedShape.text || 'Text');
    }
  };

  /**
   * Updates the text of a shape as the user types in the text input.
   * Also updates the width and height of independent text shapes.
   * @param {React.ChangeEvent<HTMLTextAreaElement>} e - The change event from the text area.
   */
  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      const { shapeId } = textInput;
      const newText = e.target.value;
  
      // Update the local state of the text input
      setTextInput({ ...textInput, value: newText });

      // Update the shape's text in the main state
      onShapesChange(prev => prev.map(s => {
        if (s.id === shapeId) {
          const updatedShape = { ...s, text: newText };
          
          // If it's an independent text shape, we need to recalculate its width and height
          if (updatedShape.type === 'text') {
            const canvas = (ref as React.RefObject<HTMLCanvasElement>).current;
            if (canvas) {
              const ctx = canvas.getContext('2d');
              if (ctx) {
                const { paddedWidth, paddedHeight } = measureText(ctx, updatedShape);
                updatedShape.width = paddedWidth;
                updatedShape.height = paddedHeight;
              }
            }
          }
          return updatedShape;
        }
        return s;
      }));
  };
  
  /**
   * Hides the text input when editing is finished (e.g., on blur or Enter).
   * It finalizes the text into the shape's data structure.
   */
  const finalizeText = () => {
    if (!textInput.visible) return;

    // The text is already updated in the main state by handleTextChange.
    // This just hides the input.
    setTextInput({ visible: false, x: 0, y: 0, value: '', shapeId: '', width: 0, height: 0 });
    setIsTextEditing(false);
  };
  
  /**
   * Keyboard controls for the text input.
   * @param {React.KeyboardEvent<HTMLTextAreaElement>} e - The keyboard event.
   */
  const handleTextKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      // Finish editing on Enter (without Shift).
      if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          finalizeText();
      }
      // Cancel editing on Escape.
      if (e.key === 'Escape') {
          finalizeText();
      }
  }

  /**
   * Finds the topmost shape at a given point on the canvas.
   * @param {Point} pos - The position to check.
   * @returns {Shape | null} The shape found, or null if none.
   */
  const findClickedShape = (pos: Point): Shape | null => {
    // Iterate backwards to find the shape on top.
    for (let i = shapes.length - 1; i >= 0; i--) {
      const shape = shapes[i];
      if (isPointInShape(pos, shape)) {
        return shape;
      }
    }
    return null;
  };

  /**
   * Finds which resize handle (if any) was clicked on a selected shape.
   * @param {Point} pos - The position of the click.
   * @param {Shape | null | undefined} shape - The currently selected shape.
   * @returns {ResizeHandle | null} The handle that was clicked, or null.
   */
  const findClickedResizeHandle = (pos: Point, shape: Shape | null | undefined): ResizeHandle | null => {
    if (!shape) return null;
    const handles = getResizeHandles(shape);
    const handleRadius = 8; // Clickable area radius
    for (const handle of Object.keys(handles) as ResizeHandle[]) {
        const handlePos = handles[handle];
        const dist = Math.sqrt(Math.pow(pos.x - handlePos.x, 2) + Math.pow(pos.y - handlePos.y, 2));
        if (dist <= handleRadius) { 
            return handle;
        }
    }
    return null;
  }

  /**
   * Finds which connector point (if any) was clicked on any shape.
   * @param {Point} pos - The position of the click.
   * @param {Shape[]} allShapes - An array of all shapes on the canvas.
   * @returns {{ shape: Shape | null; connectorIndex: number | null }} The shape and connector index that was clicked, or nulls.
   */
  const findClickedConnectorPoint = (pos: Point, allShapes: Shape[]): { shape: Shape | null; connectorIndex: number | null } => {
    const handleRadius = 8; // Clickable area radius
    for (const shape of allShapes) {
        // Connectors are not on lines/arrows/freehand drawings.
        if (shape.type === 'arrow' || shape.type === 'line' || shape.type === 'freehand') continue;
        const connectorPoints = getConnectorPoints(shape);
        for (let i = 0; i < connectorPoints.length; i++) {
            const point = connectorPoints[i];
            const dist = Math.sqrt(Math.pow(pos.x - point.x, 2) + Math.pow(pos.y - point.y, 2));
            if (dist <= handleRadius) {
                return { shape, connectorIndex: i };
            }
        }
    }
    return { shape: null, connectorIndex: null };
};

  /**
   * Updates the start and end points of connector arrows to ensure they
   * remain "stuck" to the correct connector points on their parent shapes.
   * @param {Shape[]} currentShapes - The current array of all shapes.
   * @returns {Shape[]} The updated array of shapes.
   */
  const updateConnectorPositions = (currentShapes: Shape[]): Shape[] => {
    let changed = false;
    const updatedShapes = currentShapes.map(shape => {
      // Check if this shape is a fully connected arrow.
      if (shape.type === 'arrow' && shape.startShapeId && shape.endShapeId && shape.points) {
        const startShape = currentShapes.find(s => s.id === shape.startShapeId);
        const endShape = currentShapes.find(s => s.id === shape.endShapeId);

        if (startShape && endShape && shape.startConnectorIndex !== undefined && shape.endConnectorIndex !== undefined) {
          // Get the current positions of the connector points.
          const startPoint = getConnectorPoints(startShape)[shape.startConnectorIndex];
          const endPoint = getConnectorPoints(endShape)[shape.endConnectorIndex];
          
          // If the arrow's points don't match the connector points, update them.
          if (!pointsAreEqual(shape.points[0], startPoint) || !pointsAreEqual(shape.points[1], endPoint)) {
            changed = true;
            return { ...shape, points: [startPoint, endPoint] };
          }
        }
      }
      return shape;
    });
    // Return the updated array only if changes were made.
    return changed ? updatedShapes : currentShapes;
  };
  
  /**
 * Calculates the positions of the four resize handles for a shape.
 * @param {Shape} shape - The shape to get handles for.
 * @returns {Record<ResizeHandle, Point>} An object mapping handle positions to points.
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
   * Checks if two points are identical.
   * @param {Point} p1 - The first point.
   * @param {Point} p2 - The second point.
   * @returns {boolean} True if points are equal.
   */
  const pointsAreEqual = (p1: Point, p2: Point) => p1.x === p2.x && p1.y === p2.y;


  return (
    <div className="relative w-full h-full">
      <canvas
        ref={ref}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp} // End drawing if mouse leaves canvas
        onDoubleClick={handleDoubleClick}
        className="bg-card rounded-lg shadow-inner w-full h-full"
        style={{ cursor: tool === 'eraser' ? 'cell' : tool === 'select' ? 'default' : 'crosshair' }}
      />
      {textInput.visible && (() => {
        const editingShape = shapes.find(s => s.id === textInput.shapeId);
        if (!editingShape) return null;
        
        const fontSize = 16;
        const fontFamily = 'sans-serif';
        const lineHeight = 1.4;
        
        // Common styles for both the textarea and the sizer div
        const textStyles: React.CSSProperties = {
            fontSize: `${fontSize}px`,
            fontFamily: fontFamily,
            lineHeight: lineHeight,
            textAlign: 'center',
            padding: `10px`,
            whiteSpace: 'pre-wrap', // Allow wrapping
            wordBreak: 'break-word',
        };

        return (
            <div
                style={{
                    position: 'absolute',
                    left: textInput.x,
                    top: textInput.y,
                    transform: 'translate(-50%, -50%)',
                    zIndex: 100,
                }}
            >
                {/* This hidden div is used to automatically calculate the correct width/height */}
                <div style={{...textStyles,
                            minHeight: `${fontSize * lineHeight}px`,
                            visibility: 'hidden',
                            position: 'absolute',
                            // Ensure it does not affect layout
                            top: -9999,
                            left: -9999,
                            }}
                >
                     {/* Add a non-breaking space to prevent the div from collapsing when empty */}
                    {textInput.value + ' '}
                </div>

                <textarea
                    ref={textInputRef}
                    value={textInput.value}
                    onChange={handleTextChange}
                    onBlur={finalizeText}
                    onKeyDown={handleTextKeyDown}
                    style={{
                        ...textStyles,
                        width: textInput.width,
                        height: textInput.height,
                        background: editingShape.textFillColor,
                        color: editingShape.textColor,
                        border: `${editingShape.textStrokeWidth}px ${editingShape.textStrokeStyle} ${editingShape.textStrokeColor}`,
                        outline: 'none',
                        resize: 'none',
                        overflow: 'hidden',
                        minWidth: '50px', // Prevent it from becoming too small
                        borderRadius: '4px',
                    }}
                    // This auto-resizes the textarea based on its content
                    rows={1}
                    onInput={(e) => {
                        const target = e.target as HTMLTextAreaElement;
                        target.style.height = "auto";
                        target.style.height = (target.scrollHeight) + "px";
                        target.style.width = "auto";
                        target.style.width = (target.scrollWidth) + "px";
                    }}
                />
            </div>
        )
      })()}
    </div>
  );
});

DrawingCanvas.displayName = 'DrawingCanvas';
export { DrawingCanvas };
