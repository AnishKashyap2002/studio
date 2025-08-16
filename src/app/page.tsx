
'use client';

import { useState, useRef, useCallback } from 'react';
import type { Shape, Tool, DrawingSettings, ShapeType, IdentifiedShape } from '@/lib/types';
import { Toolbar } from '@/components/toolbar';
import { DrawingCanvas } from '@/components/drawing-canvas';
import { predictShape } from '@/lib/tensorflow';
import { useToast } from '@/hooks/use-toast';
import { TooltipProvider } from '@/components/ui/tooltip';

const identifiedShapes: IdentifiedShape[] = [
  'rectangle',
  'circle',
  'square',
  'triangle',
  'line',
  'arrow',
];

export default function Home() {
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [isDrawing, setIsDrawing] = useState(false);
  const [isRefining, setIsRefining] = useState(false);

  const [settings, setSettings] = useState<DrawingSettings>({
    strokeColor: '#000000',
    fillColor: 'transparent',
    strokeWidth: 4,
    strokeStyle: 'solid',
  });
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { toast } = useToast();

  const handleShapesChange = useCallback((newShapes: Shape[] | ((prev: Shape[]) => Shape[])) => {
    setShapes(newShapes);
  }, []);

  const handleSettingsChange = (newSettings: Partial<DrawingSettings>) => {
    const newFullSettings = { ...settings, ...newSettings };
    setSettings(newFullSettings);

    if (selectedShapeId) {
      setShapes(prevShapes => 
        prevShapes.map(shape => 
          shape.id === selectedShapeId ? { ...shape, ...newSettings } : shape
        )
      );
    }
  };

  const clearCanvas = () => {
    setShapes([]);
    setSelectedShapeId(null);
    toast({ title: 'Canvas Cleared', description: 'Ready for a new masterpiece!' });
  };
  
  const handleExport = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    // Create a temporary canvas to draw shapes on a white background
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    const ctx = tempCanvas.getContext('2d');
    if (!ctx) return;
    
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);

    // This is a simplified draw - ideally we'd re-use the drawing logic
    const originalCanvasContext = canvas.getContext('2d');
    if(originalCanvasContext) {
      ctx.drawImage(canvas, 0, 0);
    }
    
    const dataUrl = tempCanvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = 'shapeshifter-drawing.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast({ title: 'Export Successful', description: 'Your drawing has been saved as a PNG.' });
  };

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
  
  const handleLoad = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const result = e.target?.result;
        if (typeof result === 'string') {
          const loadedShapes = JSON.parse(result) as Shape[];
          // Basic validation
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
    // Reset input value to allow loading the same file again
    event.target.value = '';
  };
  
  const handleRefine = async () => {
    if (!selectedShapeId) {
      toast({ variant: 'destructive', title: 'No shape selected', description: 'Please select a freehand shape to refine.' });
      return;
    }
    
    const selectedShape = shapes.find(s => s.id === selectedShapeId);
    if (!selectedShape || selectedShape.type !== 'freehand' || !selectedShape.points) {
      toast({ variant: 'destructive', title: 'Invalid Shape', description: 'Only freehand drawings can be refined.' });
      return;
    }
    
    setIsRefining(true);
    
    try {
      const tempCanvas = document.createElement('canvas');
      const boundingBox = getBoundingBox(selectedShape.points);
      const padding = 20; // Padding to ensure the whole shape is visible
      tempCanvas.width = boundingBox.maxX - boundingBox.minX + padding * 2;
      tempCanvas.height = boundingBox.maxY - boundingBox.minY + padding * 2;
      const ctx = tempCanvas.getContext('2d');
      if (!ctx) throw new Error('Could not create temporary canvas context');

      // Draw the shape on the temporary canvas with a white line on black background
      ctx.fillStyle = '#000000'; // Black background
      ctx.fillRect(0,0,tempCanvas.width, tempCanvas.height);

      ctx.strokeStyle = '#FFFFFF'; // White drawing
      ctx.lineWidth = 15; // Thicker line for better recognition
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      // Adjust points to be relative to the temporary canvas
      ctx.moveTo(selectedShape.points[0].x - boundingBox.minX + padding, selectedShape.points[0].y - boundingBox.minY + padding);
      for (let i = 1; i < selectedShape.points.length; i++) {
        ctx.lineTo(selectedShape.points[i].x - boundingBox.minX + padding, selectedShape.points[i].y - boundingBox.minY + padding);
      }
      ctx.stroke();
      
      const prediction = await predictShape(tempCanvas);
      
      if (prediction && identifiedShapes.includes(prediction as IdentifiedShape)) {
        let newShape: Shape;

        if (prediction === 'square') {
            const size = Math.max(selectedShape.width, selectedShape.height);
            newShape = {
                ...selectedShape,
                type: 'rectangle', // Visually a square, but uses rectangle drawing logic
                width: size,
                height: size,
                points: undefined,
            };
        } else {
             newShape = {
                ...selectedShape,
                type: prediction as ShapeType,
                x: selectedShape.x,
                y: selectedShape.y,
                width: selectedShape.width,
                height: selectedShape.height,
                points: (prediction === 'line' || prediction === 'arrow') ? [
                    // Create points for the start and end of the line/arrow based on bounding box
                    { x: selectedShape.x, y: selectedShape.y + selectedShape.height / 2 },
                    { x: selectedShape.x + selectedShape.width, y: selectedShape.y + selectedShape.height / 2 }
                ] : undefined,
            };
        }
        
        setShapes(prevShapes => prevShapes.map(s => s.id === selectedShapeId ? newShape : s));
        toast({ title: 'Shape Refined!', description: `Your drawing is now a beautiful ${prediction}.` });
      } else {
         throw new Error('AI did not return a valid shape.');
      }
    } catch (error) {
      console.error('Refinement failed:', error);
      toast({ variant: 'destructive', title: 'Refinement Failed', description: 'The AI could not identify your shape. Please try drawing it more clearly.' });
    } finally {
      setIsRefining(false);
    }
  };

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
            onRefine={handleRefine}
            isRefining={isRefining}
            selectedShape={shapes.find(s => s.id === selectedShapeId) || null}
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
            />
          </div>
        </main>
      </div>
    </TooltipProvider>
  );
}
