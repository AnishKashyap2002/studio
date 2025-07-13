export type Point = {
  x: number;
  y: number;
};

export type Tool = 'select' | 'pencil';

export type ShapeType = 'freehand' | 'refined';

export type RefineType = 'circle' | 'square' | 'triangle';

export type Shape = {
  id: string;
  type: ShapeType;
  points?: Point[];
  dataUrl?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
};

export type DrawingSettings = {
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
};
