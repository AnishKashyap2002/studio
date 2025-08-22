
'use client';
import { forwardRef, useLayoutEffect, useRef, useState, useEffect } from 'react';
import type { Shape, Tool, Point, DrawingSettings } from '@/lib/types';
import { v4 as uuidv4 } from 'uuid'; 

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
    onTextEditStart: () => void;
    onTextEditEnd: () => void;
  }
>(({ tool, shapes, onShapesChange, selectedShapeId, onSelectShape, isDrawing, onSetIsDrawing, settings, onRefineShape, onTextEditStart, onTextEditEnd }, ref) => {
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
    if (selectedShape && tool === 'select') {
      drawSelectionBox(ctx, selectedShape);
    }
  }, [shapes, selectedShapeId, ref, onShapesChange, tool, textInput]);
  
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
    
  }

  /**
   * Handles the mouse down event to initiate an interaction.
   * This function sets the initial state for drawing, dragging, resizing, etc.
   * @param {React.MouseEvent<HTMLCanvasElement>} e - The mouse down event.
   */
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (textInput.visible) {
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
                const { minX, minY, maxX, maxY } = getBoundingBox(shape.points);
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
        const textPadding = 10;

        
        // Common styles for both the textarea and the sizer div
        const textStyles: React.CSSProperties = {
            fontSize: `${fontSize}px`,
            fontFamily: fontFamily,
            lineHeight: lineHeight,
            textAlign: 'center',
            padding: `${textPadding}px`,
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

// --- Drawing and Helper Functions ---

/**
 * Sets the line dash style on the canvas context.
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {'solid' | 'dashed' | 'dotted'} style - The desired line style.
 */
function setLineDash(ctx: CanvasRenderingContext2D, style: 'solid' | 'dashed' | 'dotted') {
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
function getWrappedText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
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
function measureText(ctx: CanvasRenderingContext2D, shape: Shape) {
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
function drawShape(ctx: CanvasRenderingContext2D, shape: Shape, isEditingText: boolean = false) {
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
 * Calculates the positions of the connector points for a shape.
 * @param {Shape} shape - The shape to get connector points for.
 * @returns {Point[]} An array of connector points.
 */
function getConnectorPoints(shape: Shape): Point[] {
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

/**
 * Draws the selection indicator around a shape.
 * This can be a bounding box with resize handles or handles on the endpoints of lines/arrows.
 * @param {CanvasRenderingContext2D} ctx - The canvas rendering context.
 * @param {Shape} shape - The shape to draw the selection box for.
 */
function drawSelectionBox(ctx: CanvasRenderingContext2D, shape: Shape) {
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

/**
 * Checks if a given point is inside or on the edge of a shape.
 * Used for shape selection and erasing.
 * @param {Point} p - The point to check.
 * @param {Shape} shape - The shape to check against.
 * @returns {boolean} True if the point is in the shape, false otherwise.
 */
function isPointInShape(p: Point, shape: Shape): boolean {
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

/**
 * Checks if two points are identical.
 * @param {Point} p1 - The first point.
 * @param {Point} p2 - The second point.
 * @returns {boolean} True if points are equal.
 */
const pointsAreEqual = (p1: Point, p2: Point) => p1.x === p2.x && p1.y === p2.y;

    

    