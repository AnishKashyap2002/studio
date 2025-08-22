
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

export const useDrawingState = (): DrawingContextType => {
  const { state: shapes, setState: setShapes, undo: undoShapes, redo: redoShapes, canUndo: canUndoShapes, canRedo: canRedoShapes, lastChangeTimestamp: shapesLastChange } = useHistory<Shape[]>([]);
  const { state: selectedShapeId, setState: setSelectedShapeId, undo: undoSelection, redo: redoSelection, canUndo: canUndoSelection, canRedo: canRedoSelection, lastChangeTimestamp: selectionLastChange } = useHistory<string | null>(null);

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

  const undo = useCallback(() => {
    if (shapesLastChange > selectionLastChange) {
      undoShapes();
    } else {
      undoSelection();
    }
  }, [shapesLastChange, selectionLastChange, undoShapes, undoSelection]);

  const redo = useCallback(() => {
    // This logic might need refinement. If a selection happens, then a shape change, 
    // redoing the selection might not be the desired outcome. For now, it mirrors undo.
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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'z') {
        event.preventDefault();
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

export const DrawingProvider = ({ children }: { children: ReactNode }) => {
  const state = useDrawingState();
  return (
    <DrawingContext.Provider value={state}>
      {children}
    </DrawingContext.Provider>
  );
};

export const useDrawing = (): DrawingContextType => {
  const context = useContext(DrawingContext);
  if (context === undefined) {
    throw new Error('useDrawing must be used within a DrawingProvider');
  }
  return context;
};
