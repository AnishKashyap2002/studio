
'use client';

import { useRef } from 'react';
import { Toolbar } from '@/components/toolbar';
import { DrawingCanvas } from '@/components/drawing-canvas';
import { useToast } from '@/hooks/use-toast';
import { TooltipProvider } from '@/components/ui/tooltip';
import { DrawingProvider, useDrawing } from '@/context/drawing-context';


/**
 * The main page component of the ShapeShifter application.
 * It sets up the main layout and the drawing context provider.
 */
function ShapeShifterApp() {
  const { 
    shapes, 
    setShapes, 
    clearCanvas,
    selectedShapeId,
   } = useDrawing();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { toast } = useToast();
  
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
          const loadedShapes = JSON.parse(result) as any[];
          // Basic validation to ensure the file is an array of shapes
          if (Array.isArray(loadedShapes)) {
            setShapes(loadedShapes);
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
  
  const selectedShape = shapes.find(s => s.id === selectedShapeId) || null;

  return (
    <TooltipProvider>
      <div className="h-screen w-screen flex flex-col font-sans overflow-hidden">
        <main className="flex flex-1 overflow-hidden">
          <Toolbar
            onExport={handleExport}
            onSave={handleSave}
            onLoad={handleLoad}
            onClear={clearCanvas}
            selectedShape={selectedShape}
          />
          <div className="flex-1 flex items-center justify-center p-4 bg-background">
            <DrawingCanvas ref={canvasRef} />
          </div>
        </main>
      </div>
    </TooltipProvider>
  );
}


// The main export wraps the app in the DrawingProvider
export default function Home() {
  return (
    <DrawingProvider>
      <ShapeShifterApp />
    </DrawingProvider>
  )
}
