export type Point = {
  x: number;
  y: number;
};

export type Tool = 'select' | 'pencil' | 'refiner' | 'eraser' | 'rectangle' | 'circle' | 'triangle' | 'line' | 'arrow' | 'text';

export type ShapeType = 'freehand' | 'rectangle' | 'circle' | 'triangle' | 'line' | 'arrow' | 'text' | 'square';
export type IdentifiedShape = 'circle' | 'square' | 'triangle' | 'rectangle' | 'line' | 'arrow';


export type Shape = {
  id: string;
  type: ShapeType;
  points?: Point[];
  text?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
  parentId?: string; // To link text to a parent shape
};

export type DrawingSettings = {
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
};
