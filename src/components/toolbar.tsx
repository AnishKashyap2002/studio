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
  Type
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

interface ToolbarProps {
  tool: Tool;
  onToolChange: (tool: Tool) => void;
  settings: DrawingSettings;
  onSettingsChange: (settings: Partial<DrawingSettings>) => void;
  onExport: () => void;
  onSave: () => void;
  onLoad: (e: ChangeEvent<HTMLInputElement>) => void;
  onClear: () => void;
  onRefine: () => void;
  isRefining: boolean;
  selectedShape: Shape | null;
}

export function Toolbar({
  tool,
  onToolChange,
  settings,
  onSettingsChange,
  onExport,
  onSave,
  onLoad,
  onClear,
  onRefine,
  isRefining,
  selectedShape,
}: ToolbarProps) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleLoadClick = () => {
    fileInputRef.current?.click();
  };

  const isRefinable = selectedShape?.type === 'freehand';

  // Use selected shape's settings if available, otherwise global settings
  const currentSettings = {
    strokeColor: selectedShape?.strokeColor ?? settings.strokeColor,
    fillColor: selectedShape?.fillColor ?? settings.fillColor,
    strokeWidth: selectedShape?.strokeWidth ?? settings.strokeWidth,
    strokeStyle: selectedShape?.strokeStyle ?? settings.strokeStyle,
  };


  return (
    <aside className="w-64 flex flex-col bg-card border-r p-2 gap-4 shadow-md overflow-y-auto">
      <div className="flex items-center gap-2 p-2">
        <Logo className="w-8 h-8 text-primary" />
        <h1 className="text-xl font-bold tracking-tight">ShapeShifter</h1>
      </div>
      <Separator />

      <div className="px-2">
        <Label className="text-xs text-muted-foreground">Tools</Label>
        <div className="grid grid-cols-3 gap-2 mt-2">
          <ToolbarButton tooltip="Select (V)" isActive={tool === 'select'} onClick={() => onToolChange('select')}>
            <MousePointer className="w-5 h-5" />
          </ToolbarButton>
          <ToolbarButton tooltip="Pencil (P)" isActive={tool === 'pencil'} onClick={() => onToolChange('pencil')}>
            <Pencil className="w-5 h-5" />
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

      <div className="flex flex-col gap-4 px-2">
        <Label className="text-xs text-muted-foreground">Styling</Label>
        <div className="flex items-center justify-between">
          <Label htmlFor="stroke-color" className="text-sm">Stroke</Label>
          <ColorPicker
            color={currentSettings.strokeColor}
            onChange={(color) => onSettingsChange({ strokeColor: color })}
          />
        </div>

        <div className="flex items-center justify-between">
          <Label htmlFor="fill-color" className="text-sm">Fill</Label>
          <ColorPicker
            color={currentSettings.fillColor}
            onChange={(color) => onSettingsChange({ fillColor: color })}
          />
        </div>

        <div>
          <Label htmlFor="stroke-width" className="text-sm">Stroke Width</Label>
          <div className="flex items-center gap-2 mt-2">
            <Slider
              id="stroke-width"
              min={1}
              max={50}
              step={1}
              value={[currentSettings.strokeWidth]}
              onValueChange={(value) => onSettingsChange({ strokeWidth: value[0] })}
            />
            <span className="text-sm font-mono w-8 text-center">{currentSettings.strokeWidth}</span>
          </div>
        </div>
      </div>

      <Separator />

      <div className="flex flex-col gap-3 px-2">
        <Label className="text-xs text-muted-foreground">AI Actions</Label>
        <Button onClick={onRefine} disabled={!isRefinable || isRefining} className="w-full">
          {isRefining ? <Loader className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
          <span className="ml-2">{isRefining ? 'Refining...' : 'Auto-Refine Selected'}</span>
        </Button>
      </div>

      <div className="mt-auto">
        <Separator />
        <div className="grid grid-cols-2 gap-2 p-2 pt-4">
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
          <input type="file" ref={fileInputRef} onChange={onLoad} accept=".json" className="hidden" />
        </div>
      </div>
    </aside>
  );
}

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

function ColorPicker({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  const colors = [
    '#000000', 'transparent', '#FF3B30', '#FF9500', '#FFCC00', '#4CD964', '#5AC8FA', '#007AFF', '#5856D6',
  ];

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="icon" className="w-8 h-8">
          <div className="w-5 h-5 rounded-full border" style={{ backgroundColor: color === 'transparent' ? '#FFFFFF' : color, backgroundImage: color === 'transparent' ? `url("data:image/svg+xml,%3csvg width='100%25' height='100%25' xmlns='http://www.w3.org/2000/svg'%3e%3crect width='100%25' height='100%25' fill='none' stroke='%23D1D5DB' stroke-width='1' stroke-dasharray='2%2c 2' stroke-linecap='square'/%3e%3c/svg%3e")` : 'none' }} />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-2">
        <div className="grid grid-cols-5 gap-1">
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
