
'use client';
import { createContext, useContext, ReactNode, useState, useCallback, useEffect } from 'react';
import type { Shape, DrawingSettings, Tool, IdentifiedShape } from '@/lib/types';
import { useHistory } from '@/hooks/use-history';
import { useToast } from '@/hooks/use-toast';
import { predictShape } from '@/lib/tensorflow';
import { getBoundingBox } from '@/lib/canvas-drawing';

/**
 * An array of shape names that the AI model can identify.
 * This is used to validate the output from the prediction function.
 */
const identifiedShapes: IdentifiedShape[] = [
  'rectangle',
  'circle',
  'square',
  'triangle',
  'line',
  'arrow',
];


interface DrawingContextType {
  // State
  tool: Tool;
  shapes: Shape[];
  selectedShapeId: string | null;
  isDrawing: boolean;
  isTextEditing: boolean;
  settings: DrawingSettings;
  canUndo: boolean;
  canRedo: boolean;

  // Actions
  onToolChange: (tool: Tool) => void;
  onShapesChange: (newShapes: Shape[] | ((prev: Shape[]) => Shape[])) => void;
  onSelectShape: (id: string | null) => void;
  onSetIsDrawing: (isDrawing: boolean) => void;
  onSettingsChange: (newSettings: Partial<DrawingSettings>) => void;
  clearCanvas: () => void;
  undo: () => void;
  redo: () => void;
  onRefineShape: (shapeId: string) => Promise<void>;
  onTextEditStart: () => void;
  onTextEditEnd: () => void;
  setIsTextEditing: (isEditing: boolean) => void;
}

const DrawingContext = createContext<DrawingContextType | undefined>(undefined);

/**
 * This is the main hook that encapsulates all the drawing state and logic.
 * It uses the useHistory hook to manage undo/redo for both shapes and selections.
 */
export const useDrawingState = (): DrawingContextType => {
  // === HISTORY STATE MANAGEMENT ===
  // We use the useHistory hook twice: once for the shapes array, and once for the selected shape ID.
  const { state: shapes, setState: setShapes, undo: undoShapes, redo: redoShapes, canUndo: canUndoShapes, canRedo: canRedoShapes, lastChangeTimestamp: shapesLastChange } = useHistory<Shape[]>([]);
  const { state: selectedShapeId, setState: setSelectedShapeId, undo: undoSelection, redo: redoSelection, canUndo: canUndoSelection, canRedo: canRedoSelection, lastChangeTimestamp: selectionLastChange } = useHistory<string | null>(null);

  // === OTHER UI STATE ===
  const [tool, setTool] = useState<Tool>('select');
  const [isDrawing, setIsDrawing] = useState(false);
  const [isTextEditing, setIsTextEditing] = useState(false);
  const [settings, setSettings] = useState<DrawingSettings>({
    strokeColor: '#000000',
    fillColor: 'transparent',
    strokeWidth: 4,
    strokeStyle: 'solid',
    textColor: '#000000',
    textFillColor: 'transparent',
    textStrokeColor: '#000000',
    textStrokeWidth: 1,
    textStrokeStyle: 'solid',
  });
  
  const { toast } = useToast();

  // === INTELLIGENT UNDO/REDO LOGIC ===
  // This is the core of the intelligent undo system. It checks which action 
  // (shape change or selection change) was performed last and undoes that specific action.
  const undo = useCallback(() => {
    if (shapesLastChange > selectionLastChange) {
      if (canUndoShapes) undoShapes();
    } else {
      if (canUndoSelection) undoSelection();
    }
  }, [shapesLastChange, selectionLastChange, undoShapes, undoSelection, canUndoShapes, canUndoSelection]);

  const redo = useCallback(() => {
    // The redo logic mirrors the undo logic, redoing the most recent action type.
    if (shapesLastChange > selectionLastChange) {
        if (canRedoShapes) redoShapes();
        else if(canRedoSelection) redoSelection();
    } else {
        if (canRedoSelection) redoSelection();
        else if (canRedoShapes) redoShapes();
    }
  }, [shapesLastChange, selectionLastChange, redoShapes, redoSelection, canRedoShapes, canRedoSelection]);

  const canUndo = canUndoShapes || canUndoSelection;
  const canRedo = canRedoShapes || canRedoSelection;

  // === KEYBOARD SHORTCUTS FOR UNDO/REDO ===
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Check for Ctrl+Z or Cmd+Z
      if ((event.metaKey || event.ctrlKey) && event.key === 'z') {
        event.preventDefault();
        // Check for Shift key for redo
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo]);


  // === STATE UPDATE FUNCTIONS ===
  const onShapesChange = useCallback((newShapes: Shape[] | ((prev: Shape[]) => Shape[])) => {
    setShapes(newShapes);
  }, [setShapes]);

  const onSelectShape = useCallback((id: string | null) => {
    setSelectedShapeId(id);
  }, [setSelectedShapeId]);


  const onSettingsChange = useCallback((newSettings: Partial<DrawingSettings>) => {
    // Always update the global settings for the next shape to be created.
    setSettings(prev => ({...prev, ...newSettings}));

    // If a shape is currently selected, apply the changes to it as well.
    if (selectedShapeId) {
      onShapesChange(prevShapes =>
        prevShapes.map(shape =>
          shape.id === selectedShapeId ? { ...shape, ...newSettings } : shape
        )
      );
    }
  }, [selectedShapeId, onShapesChange]);


  const clearCanvas = useCallback(() => {
    setShapes([]);
    setSelectedShapeId(null);
    toast({ title: 'Canvas Cleared', description: 'Ready for a new masterpiece!' });
  }, [setShapes, setSelectedShapeId, toast]);

  const onRefineShape = async (shapeId: string) => {
    const selectedShape = shapes.find(s => s.id === shapeId);
    if (!selectedShape || (selectedShape.type !== 'freehand' && selectedShape.type !== 'refiner') || !selectedShape.points) {
      toast({ variant: 'destructive', title: 'Invalid Shape', description: 'Only freehand drawings can be refined.' });
      return;
    }
    
    try {
      const tempCanvas = document.createElement('canvas');
      const boundingBox = getBoundingBox(selectedShape.points);
      const padding = 40;
      tempCanvas.width = boundingBox.maxX - boundingBox.minX + padding * 2;
      tempCanvas.height = boundingBox.maxY - boundingBox.minY + padding * 2;
      const ctx = tempCanvas.getContext('2d');
      if (!ctx) throw new Error('Could not create temporary canvas context');

      ctx.fillStyle = 'white';
      ctx.fillRect(0,0,tempCanvas.width, tempCanvas.height);

      ctx.strokeStyle = 'black';
      ctx.lineWidth = Math.max(8, selectedShape.strokeWidth * 2);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(selectedShape.points[0].x - boundingBox.minX + padding, selectedShape.points[0].y - boundingBox.minY + padding);
      for (let i = 1; i < selectedShape.points.length; i++) {
        ctx.lineTo(selectedShape.points[i].x - boundingBox.minX + padding, selectedShape.points[i].y - boundingBox.minY + padding);
      }
      ctx.stroke();
      
      const prediction = await predictShape(tempCanvas);
      
      if (prediction && identifiedShapes.includes(prediction as IdentifiedShape)) {
        let newShape: Shape = {
          ...selectedShape,
          type: prediction as any, //TODO: fix type
          points: undefined,
        };
        
        onShapesChange(prevShapes => prevShapes.map(s => s.id === shapeId ? newShape : s));
        onSelectShape(shapeId);
        toast({ title: 'Shape Refined!', description: `Your drawing is now a beautiful ${prediction}.` });
      } else {
         throw new Error('AI did not return a valid shape.');
      }
    } catch (error) {
      console.error('Refinement failed:', error);
      toast({ variant: 'destructive', title: 'Refinement Failed', description: 'Could not identify the shape. Please try drawing it more clearly.' });
    }
  };

  // Return the public API for the drawing context
  return {
    tool,
    shapes,
    selectedShapeId,
    isDrawing,
    isTextEditing,
    settings,
    canUndo,
    canRedo,
    onToolChange: setTool,
    onShapesChange,
    onSelectShape,
    onSetIsDrawing: setIsDrawing,
    onSettingsChange,
    clearCanvas,
    undo,
    redo,
    onRefineShape,
    onTextEditStart: () => setIsTextEditing(true),
    onTextEditEnd: () => setIsTextEditing(false),
    setIsTextEditing,
  };
};

/**
 * This is the provider component that wraps the part of the app that needs access to the drawing state.
 */
export const DrawingProvider = ({ children }: { children: ReactNode }) => {
  const state = useDrawingState();
  return (
    <DrawingContext.Provider value={state}>
      {children}
    </DrawingContext.Provider>
  );
};

/**
* This is the consumer hook that components use to access the drawing state and actions.
*/
export const useDrawing = (): DrawingContextType => {
  const context = useContext(DrawingContext);
  if (context === undefined) {
    throw new Error('useDrawing must be used within a DrawingProvider');
  }
  return context;
};
