
'use client';

import { useState, useRef, useCallback } from 'react';
import type { Shape, Tool, DrawingSettings, ShapeType, IdentifiedShape } from '@/lib/types';
import { Toolbar } from '@/components/toolbar';
import { DrawingCanvas } from '@/components/drawing-canvas';
import { predictShape } from '@/lib/tensorflow';
import { useToast } from '@/hooks/use-toast';
import { TooltipProvider } from '@/components/ui/tooltip';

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

/**
 * The main page component of the ShapeShifter application.
 * It manages the overall application state, including shapes, tools, and settings,
 * and orchestrates interactions between the toolbar and the drawing canvas.
 */
export default function Home() {
  // State management
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [isDrawing, setIsDrawing] = useState(false);
  const [isTextEditing, setIsTextEditing] = useState(false);

  // Global settings for new shapes
  const [settings, setSettings] = useState<DrawingSettings>({
    strokeColor: '#000000',
    fillColor: 'transparent',
    strokeWidth: 4,
    strokeStyle: 'solid',
  });
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { toast } = useToast();

  /**
   * A memoized callback for updating the shapes array.
   * This is passed down to the canvas to prevent unnecessary re-renders.
   */
  const handleShapesChange = useCallback((newShapes: Shape[] | ((prev: Shape[]) => Shape[])) => {
    setShapes(newShapes);
  }, []);

  /**
   * Updates the global drawing settings or the properties of the selected shape.
   * The behavior is context-dependent based on whether text is being edited.
   * @param {Partial<DrawingSettings>} newSettings - The new settings to apply.
   */
  const handleSettingsChange = (newSettings: Partial<DrawingSettings>) => {
    // If a shape is selected, apply settings directly to it.
    if (selectedShapeId) {
      setShapes(prevShapes =>
        prevShapes.map(shape => {
          if (shape.id === selectedShapeId) {
            const updatedShape = { ...shape };
            // If we are in text editing mode, apply settings to the text properties.
            if (isTextEditing) {
              if (newSettings.strokeColor !== undefined) {
                updatedShape.textColor = newSettings.strokeColor;
              }
              if (newSettings.fillColor !== undefined) {
                updatedShape.textFillColor = newSettings.fillColor;
              }
              if (newSettings.strokeWidth !== undefined) {
                // Apply stroke width to text border, not the whole shape
                updatedShape.strokeWidth = newSettings.strokeWidth;
              }
              return updatedShape;
            } else {
              // Otherwise, apply to the shape itself.
              // We only merge the new settings, not overwrite the whole shape.
              return { ...shape, ...newSettings };
            }
          }
          return shape;
        })
      );
    } else {
        // If no shape is selected, update the global settings for the next shape.
        setSettings(prev => ({...prev, ...newSettings}));
    }
  };


  /**
   * Clears all shapes from the canvas.
   */
  const clearCanvas = () => {
    setShapes([]);
    setSelectedShapeId(null);
    toast({ title: 'Canvas Cleared', description: 'Ready for a new masterpiece!' });
  };
  
  /**
   * Exports the current canvas content as a PNG image.
   * It draws the canvas onto a temporary canvas with a white background before exporting.
   */
  const handleExport = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    // Create a temporary canvas to add a white background for the export
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    const ctx = tempCanvas.getContext('2d');
    if (!ctx) return;
    
    // Fill the background
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);

    // Draw the current canvas content on top
    const originalCanvasContext = canvas.getContext('2d');
    if(originalCanvasContext) {
      ctx.drawImage(canvas, 0, 0);
    }
    
    // Trigger download
    const dataUrl = tempCanvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = 'shapeshifter-drawing.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast({ title: 'Export Successful', description: 'Your drawing has been saved as a PNG.' });
  };

  /**
   * Saves the current drawing state (the shapes array) as a JSON file.
   */
  const handleSave = () => {
    const data = JSON.stringify(shapes, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'shapeshifter-drawing.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast({ title: 'Drawing Saved', description: 'Your work is safe and sound.' });
  };
  
  /**
   * Loads a drawing from a selected JSON file.
   * @param {React.ChangeEvent<HTMLInputElement>} event - The file input change event.
   */
  const handleLoad = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const result = e.target?.result;
        if (typeof result === 'string') {
          const loadedShapes = JSON.parse(result) as Shape[];
          // Basic validation to ensure the file is an array of shapes
          if (Array.isArray(loadedShapes)) {
            setShapes(loadedShapes);
            setSelectedShapeId(null);
            toast({ title: 'Drawing Loaded', description: 'Your masterpiece is back on the canvas.' });
          } else {
            throw new Error('Invalid file format');
          }
        }
      } catch (error) {
        toast({
          variant: 'destructive',
          title: 'Load Failed',
          description: 'The selected file is not a valid ShapeShifter drawing.',
        });
      }
    };
    reader.readAsText(file);
    // Reset the input value to allow loading the same file again.
    event.target.value = '';
  };
  
  /**
   * Handles the automatic refinement of a freehand drawing into a geometric shape.
   * This is called when drawing with the 'Refiner' tool is completed.
   * @param {string} shapeId - The ID of the freehand shape to refine.
   */
  const handleRefineShape = async (shapeId: string) => {
    const selectedShape = shapes.find(s => s.id === shapeId);
    if (!selectedShape || (selectedShape.type !== 'freehand' && selectedShape.type !== 'refiner') || !selectedShape.points) {
      toast({ variant: 'destructive', title: 'Invalid Shape', description: 'Only freehand drawings can be refined.' });
      return;
    }
    
    try {
      // 1. Create a temporary canvas to draw the isolated shape for prediction.
      const tempCanvas = document.createElement('canvas');
      const boundingBox = getBoundingBox(selectedShape.points);
      const padding = 40; // Add padding around the shape for better prediction
      tempCanvas.width = boundingBox.maxX - boundingBox.minX + padding * 2;
      tempCanvas.height = boundingBox.maxY - boundingBox.minY + padding * 2;
      const ctx = tempCanvas.getContext('2d');
      if (!ctx) throw new Error('Could not create temporary canvas context');

      // 2. Draw the shape on the temporary canvas with a white background and black pen,
      //    as expected by the Teachable Machine model.
      ctx.fillStyle = 'white';
      ctx.fillRect(0,0,tempCanvas.width, tempCanvas.height);

      ctx.strokeStyle = 'black';
      ctx.lineWidth = Math.max(8, selectedShape.strokeWidth * 2); // Use a thick line
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      // Adjust coordinates to fit within the temporary canvas
      ctx.moveTo(selectedShape.points[0].x - boundingBox.minX + padding, selectedShape.points[0].y - boundingBox.minY + padding);
      for (let i = 1; i < selectedShape.points.length; i++) {
        ctx.lineTo(selectedShape.points[i].x - boundingBox.minX + padding, selectedShape.points[i].y - boundingBox.minY + padding);
      }
      ctx.stroke();
      
      // 3. Get the prediction from the TensorFlow model.
      const prediction = await predictShape(tempCanvas);
      
      // 4. If a valid shape is predicted, replace the freehand drawing with the new shape.
      if (prediction && identifiedShapes.includes(prediction as IdentifiedShape)) {
        let newShape: Shape;

       newShape = {
       ...selectedShape,
       type: prediction as ShapeType,
       // Clear points as it's no longer a freehand/refiner shape
       points: undefined,
       };
        
        // Update the state
        setShapes(prevShapes => prevShapes.map(s => s.id === shapeId ? newShape : s));
        setSelectedShapeId(shapeId); // Keep the new shape selected
        toast({ title: 'Shape Refined!', description: `Your drawing is now a beautiful ${prediction}.` });
      } else {
         throw new Error('AI did not return a valid shape.');
      }
    } catch (error) {
      console.error('Refinement failed:', error);
      toast({ variant: 'destructive', title: 'Refinement Failed', description: 'Could not identify the shape. Please try drawing it more clearly.' });
    }
  };

  /**
   * A helper function to calculate the bounding box of a set of points.
   * @param {Array<{x: number, y: number}>} points - The points of the freehand drawing.
   * @returns The min/max X and Y coordinates.
   */
  const getBoundingBox = (points: {x: number, y: number}[]) => {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    points.forEach(p => {
        minX = Math.min(minX, p.x);
        minY = Math.min(minY, p.y);
        maxX = Math.max(maxX, p.x);
        maxY = Math.max(maxY, p.y);
    });
    return { minX, minY, maxX, maxY };
  };

  return (
    <TooltipProvider>
      <div className="h-screen w-screen flex flex-col font-sans overflow-hidden">
        <main className="flex flex-1 overflow-hidden">
          <Toolbar
            tool={tool}
            onToolChange={setTool}
            settings={settings}
            onSettingsChange={handleSettingsChange}
            onExport={handleExport}
            onSave={handleSave}
            onLoad={handleLoad}
            onClear={clearCanvas}
            selectedShape={shapes.find(s => s.id === selectedShapeId) || null}
            isTextEditing={isTextEditing}
          />
          <div className="flex-1 flex items-center justify-center p-4 bg-background">
            <DrawingCanvas
              ref={canvasRef}
              tool={tool}
              shapes={shapes}
              onShapesChange={handleShapesChange}
              selectedShapeId={selectedShapeId}
              onSelectShape={setSelectedShapeId}
              isDrawing={isDrawing}
              onSetIsDrawing={setIsDrawing}
              settings={settings}
              onRefineShape={handleRefineShape}
              onTextEditStart={() => setIsTextEditing(true)}
              onTextEditEnd={() => setIsTextEditing(false)}
            />
          </div>
        </main>
      </div>
    </TooltipProvider>
  );
}
