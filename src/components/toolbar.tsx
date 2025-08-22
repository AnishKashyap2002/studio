
'use client';

import React from "react"

import {
  MousePointer,
  Pencil,
  Trash2,
  Download,
  Save,
  Upload,
  Sparkles,
  Loader,
  Circle,
  RectangleHorizontal,
  Triangle,
  Eraser,
  Minus,
  ArrowRight,
  Type,
  Wand2,
  Undo2,
  Redo2,
} from 'lucide-react';
import type { ChangeEvent } from 'react';
import type { Tool, DrawingSettings, Shape } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { Popover, PopoverTrigger, PopoverContent } from '@/components/ui/popover';
import { Slider } from '@/components/ui/slider';
import { Label } from '@/components/ui/label';
import { Logo } from './icons';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"


/**
 * Props for the Toolbar component.
 */
interface ToolbarProps {
  tool: Tool; // The currently active tool.
  onToolChange: (tool: Tool) => void; // Callback to change the active tool.
  settings: DrawingSettings; // The current global drawing settings.
  onSettingsChange: (settings: Partial<DrawingSettings>) => void; // Callback to update drawing settings.
  onExport: () => void; // Callback to export the canvas as a PNG.
  onSave: () => void; // Callback to save the drawing as a JSON file.
  onLoad: (e: ChangeEvent<HTMLInputElement>) => void; // Callback to load a drawing from a JSON file.
  onClear: () => void; // Callback to clear the canvas.
  selectedShape: Shape | null; // The currently selected shape, if any.
  isTextEditing: boolean; // Whether text is currently being edited.
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
}

/**
 * The main sidebar toolbar for the application.
 * It contains tool selection, styling options, and file operations.
 */
export function Toolbar({
  tool,
  onToolChange,
  settings,
  onSettingsChange,
  onExport,
  onSave,
  onLoad,
  onClear,
  selectedShape,
  isTextEditing,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
}: ToolbarProps) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Programmatically triggers the hidden file input element.
  const handleLoadClick = () => {
    fileInputRef.current?.click();
  };

  // Determines the current settings to display.
  // If a shape is selected, its properties are shown. 
  // Otherwise, the global settings are shown.
  const currentSettings: DrawingSettings = selectedShape ? {
    strokeColor: selectedShape.strokeColor,
    fillColor: selectedShape.fillColor,
    strokeWidth: selectedShape.strokeWidth,
    strokeStyle: selectedShape.strokeStyle,
    textColor: selectedShape.textColor,
    textFillColor: selectedShape.textFillColor,
    textStrokeColor: selectedShape.textStrokeColor,
    textStrokeWidth: selectedShape.textStrokeWidth,
    textStrokeStyle: selectedShape.textStrokeStyle,
  } : settings;


  return (
    <aside className="w-64 flex flex-col bg-card border-r p-2 gap-4 shadow-md overflow-y-auto">
      {/* Header */}
      <div className="flex items-center gap-2 p-2">
        <Logo className="w-8 h-8 text-primary" />
        <h1 className="text-xl font-bold tracking-tight">ShapeShifter</h1>
      </div>
      <Separator />

      {/* Tools Section */}
      <div className="px-2">
        <Label className="text-xs text-muted-foreground">Tools</Label>
        <div className="grid grid-cols-3 gap-2 mt-2">
          <ToolbarButton tooltip="Select (V)" isActive={tool === 'select'} onClick={() => onToolChange('select')}>
            <MousePointer className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Pencil (P)" isActive={tool === 'pencil'} onClick={() => onToolChange('pencil')}>
            <Pencil className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Refiner (A)" isActive={tool === 'refiner'} onClick={() => onToolChange('refiner')}>
            <Wand2 className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Eraser (E)" isActive={tool === 'eraser'} onClick={() => onToolChange('eraser')}>
            <Eraser className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Rectangle (R)" isActive={tool === 'rectangle'} onClick={() => onToolChange('rectangle')}>
            <RectangleHorizontal className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Circle (C)" isActive={tool === 'circle'} onClick={() => onToolChange('circle')}>
            <Circle className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Triangle" isActive={tool === 'triangle'} onClick={() => onToolChange('triangle')}>
            <Triangle className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Line" isActive={tool === 'line'} onClick={() => onToolChange('line')}>
            <Minus className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Arrow" isActive={tool === 'arrow'} onClick={() => onToolChange('arrow')}>
            <ArrowRight className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Text (T)" isActive={tool === 'text'} onClick={() => onToolChange('text')}>
            <Type className="w-5 h-5" />
          </ToolbarButton>
        </div>
      </div>
      
      <Separator />

      {/* Styling Section */}
      <div className="flex flex-col gap-4 px-2">
        <Label className="text-xs text-muted-foreground">Styling</Label>
        
        {/* Shape Styling */}
        <div className="flex items-center justify-between">
          <Label htmlFor="stroke-color" className="text-sm">Shape Border</Label>
          <ColorPicker
            color={currentSettings.strokeColor}
            onChange={(color) => onSettingsChange({ strokeColor: color })}
          />
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="fill-color" className="text-sm">Shape Fill</Label>
          <ColorPicker
            color={currentSettings.fillColor}
            onChange={(color) => onSettingsChange({ fillColor: color })}
          />
        </div>
        <div>
          <Label htmlFor="stroke-width" className="text-sm">Shape Border Width</Label>
          <div className="flex items-center gap-2 mt-2">
            <Slider
              id="stroke-width"
              min={0}
              max={50}
              step={1}
              value={[currentSettings.strokeWidth]}
              onValueChange={(value) => onSettingsChange({ strokeWidth: value[0] })}
            />
            <span className="text-sm font-mono w-8 text-center">{currentSettings.strokeWidth}</span>
          </div>
        </div>
         <div>
          <Label htmlFor="stroke-style" className="text-sm">Shape Border Style</Label>
          <Select value={currentSettings.strokeStyle} onValueChange={(value: 'solid' | 'dashed' | 'dotted') => onSettingsChange({ strokeStyle: value })}>
            <SelectTrigger className="w-full mt-1 h-9">
              <SelectValue placeholder="Style" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="solid">Solid</SelectItem>
              <SelectItem value="dashed">Dashed</SelectItem>
              <SelectItem value="dotted">Dotted</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Separator />

        {/* Text Styling */}
        <Label className="text-xs text-muted-foreground">Text Styling</Label>
         <div className="flex items-center justify-between">
          <Label htmlFor="text-color" className="text-sm">Text Border</Label>
          <ColorPicker
            color={currentSettings.textStrokeColor}
            onChange={(color) => onSettingsChange({ textStrokeColor: color })}
          />
        </div>
        <div className="flex items-center justify-between">
          <Label htmlFor="text-fill-color" className="text-sm">Text Fill</Label>
          <ColorPicker
            color={currentSettings.textFillColor}
            onChange={(color) => onSettingsChange({ textFillColor: color })}
          />
        </div>
         <div className="flex items-center justify-between">
          <Label htmlFor="text-color-main" className="text-sm">Text Color</Label>
          <ColorPicker
            color={currentSettings.textColor}
            onChange={(color) => onSettingsChange({ textColor: color })}
          />
        </div>
         <div>
          <Label htmlFor="text-stroke-width" className="text-sm">Text Border Width</Label>
          <div className="flex items-center gap-2 mt-2">
            <Slider
              id="text-stroke-width"
              min={0}
              max={20}
              step={1}
              value={[currentSettings.textStrokeWidth]}
              onValueChange={(value) => onSettingsChange({ textStrokeWidth: value[0] })}
            />
            <span className="text-sm font-mono w-8 text-center">{currentSettings.textStrokeWidth}</span>
          </div>
        </div>
         <div>
          <Label htmlFor="text-stroke-style" className="text-sm">Text Border Style</Label>
          <Select value={currentSettings.textStrokeStyle} onValueChange={(value: 'solid' | 'dashed' | 'dotted') => onSettingsChange({ textStrokeStyle: value })}>
            <SelectTrigger className="w-full mt-1 h-9">
              <SelectValue placeholder="Style" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="solid">Solid</SelectItem>
              <SelectItem value="dashed">Dashed</SelectItem>
              <SelectItem value="dotted">Dotted</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* File Operations Section */}
      <div className="mt-auto">
        <Separator />
        <div className="grid grid-cols-2 gap-2 p-2 pt-4">
          <ToolbarButton tooltip="Undo (Ctrl+Z)" onClick={onUndo} disabled={!canUndo}>
            <Undo2 className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Redo (Ctrl+Shift+Z)" onClick={onRedo} disabled={!canRedo}>
            <Redo2 className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Save" onClick={onSave}>
            <Save className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Load" onClick={handleLoadClick}>
            <Upload className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Export PNG" onClick={onExport}>
            <Download className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Clear Canvas" onClick={onClear}>
            <Trash2 className="w-5 h-5" />
          </ToolbarButton>
          {/* Hidden file input for the load functionality */}
          <input type="file" ref={fileInputRef} onChange={onLoad} accept=".json" className="hidden" />
        </div>
      </div>
    </aside>
  );
}

/**
 * A reusable button component for the toolbar with a tooltip.
 * @param {object} props - Component props.
 * @param {string} props.tooltip - The text to display in the tooltip.
 * @param {boolean} props.isActive - Whether the button should be styled as active.
 * @param {React.ReactNode} props.children - The icon or content of the button.
 */
function ToolbarButton({ tooltip, isActive, children, ...props }: any) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant={isActive ? 'secondary' : 'ghost'} size="icon" {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">
        <p>{tooltip}</p>
      </TooltipContent>
    </Tooltip>
  );
}

/**
 * A color picker component with a popover for selecting predefined colors or a custom color.
 * @param {object} props - Component props.
 * @param {string} props.color - The currently selected color.
 * @param {(color: string) => void} props.onChange - Callback when a new color is selected.
 */
function ColorPicker({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  // Predefined color palette
  const colors = [
    '#000000', 'transparent', '#FF3B30', '#FF9500', '#FFCC00', '#4CD964', '#5AC8FA', '#007AFF', '#5856D6',
  ];

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" className="w-8 h-8">
          {/* The color swatch preview */}
          <div className="w-5 h-5 rounded-full border" style={{ backgroundColor: color === 'transparent' ? '#FFFFFF' : color, backgroundImage: color === 'transparent' ? `url("data:image/svg+xml,%3csvg width='100%25' height='100%25' xmlns='http://www.w3.org/2000/svg'%3e%3crect width='100%25' height='100%25' fill='none' stroke='%23D1D5DB' stroke-width='1' stroke-dasharray='2%2c 2' stroke-linecap='square'/%3e%3c/svg%3e")` : 'none' }} />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-2">
        <div className="grid grid-cols-5 gap-1">
          {/* Render predefined color buttons */}
          {colors.map((c) => (
            <Button
              key={c}
              variant="outline"
              size="icon"
              className="w-8 h-8"
              onClick={() => onChange(c)}
            >
              <div
                className={`w-5 h-5 rounded-full border ${color === c ? 'ring-2 ring-primary ring-offset-2' : ''}`}
                style={{ backgroundColor: c === 'transparent' ? '#FFFFFF' : c, backgroundImage: c === 'transparent' ? `url("data:image/svg+xml,%3csvg width='100%25' height='100%25' xmlns='http://www.w3.org/2000/svg'%3e%3crect width='100%25' height='100%25' fill='none' stroke='%23D1D5DB' stroke-width='1' stroke-dasharray='2%2c 2' stroke-linecap='square'/%3e%3c/svg%3e")` : 'none' }}
              />
            </Button>
          ))}
          {/* The native HTML color picker for custom colors */}
          <input
            type="color"
            value={color === 'transparent' ? '#ffffff' : color}
            onChange={(e) => onChange(e.target.value)}
            className="w-8 h-8 p-0 border-none bg-transparent cursor-pointer"
            style={{ WebkitAppearance: 'none', MozAppearance: 'none', appearance: 'none' }}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
