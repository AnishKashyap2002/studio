
/**
 * Represents a 2D point on the canvas.
 */
export type Point = {
  x: number;
  y: number;
};

/**
 * Defines the available tools in the toolbar.
 * 'select': For selecting, moving, and resizing shapes.
 * 'pencil': For freehand drawing.
 * 'refiner': A special freehand tool that automatically refines the drawing into a geometric shape.
 * 'eraser': For deleting shapes.
 * 'rectangle', 'circle', 'triangle', 'line', 'arrow': For drawing specific geometric shapes.
 * 'text': For adding text to the canvas or to existing shapes.
 */
export type Tool = 'select' | 'pencil' | 'refiner' | 'eraser' | 'rectangle' | 'circle' | 'triangle' | 'line' | 'arrow' | 'text';

/**
 * Defines the types of shapes that can be drawn on the canvas.
 * 'freehand': A path drawn with the pencil or refiner tool.
 * 'square': A special case of a rectangle, but can be identified by the AI.
 */
export type ShapeType = 'freehand' | 'rectangle' | 'circle' | 'triangle' | 'line' | 'arrow' | 'text' | 'square' | 'refiner' ;

/**
 * The set of shapes that the AI model can identify and refine into.
 */
export type IdentifiedShape = 'circle' | 'square' | 'triangle' | 'rectangle' | 'line' | 'arrow';


/**
 * Represents a single shape or element on the canvas.
 */
export type Shape = {
  id: string; // Unique identifier for the shape
  type: ShapeType; // The type of the shape
  points?: Point[]; // An array of points, used for freehand, lines, and arrows
  text?: string; // Text content associated with the shape
  x: number; // The x-coordinate of the shape's top-left corner (or bounding box)
  y: number; // The y-coordinate of the shape's top-left corner (or bounding box)
  width: number; // The width of the shape's bounding box
  height: number; // The height of the shape's bounding box
  // Styling properties
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
  // --- Text-specific styling ---
  textColor: string;
  textFillColor: string;
  textStrokeColor: string;
  textStrokeWidth: number;
  textStrokeStyle: 'solid' | 'dashed' | 'dotted';
  // --- Connector properties ---
  // The ID of the shape this connector starts from
  startShapeId?: string;
  // The ID of the shape this connector ends at
  endShapeId?: string;
  // The index of the connector point on the start shape
  startConnectorIndex?: number;
  // The index of the connector point on the end shape
  endConnectorIndex?: number;
};

/**
 * Represents the global drawing settings that can be configured from the toolbar.
 */
export type DrawingSettings = {
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  strokeStyle: 'solid' | 'dashed' | 'dotted';
  textColor: string;
  textFillColor: string;
  textStrokeColor: string;
  textStrokeWidth: number;
  textStrokeStyle: 'solid' | 'dashed' | 'dotted';
};
