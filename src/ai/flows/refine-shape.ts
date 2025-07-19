'use server';
/**
 * @fileOverview A flow for identifying a hand-drawn shape.
 *
 * - refineShape - A function that takes a drawing and returns the identified shape.
 * - RefineShapeInput - The input type for the refineShape function.
 * - RefineShapeOutput - The return type for the refineShape function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'zod';
import {IdentifiedShape} from '@/lib/types';

const RefineShapeInputSchema = z.object({
  roughShapeDataUri: z
    .string()
    .describe(
      "A PNG image of a simple, single, hand-drawn shape on a transparent background, as a data URI. Expected format: 'data:image/png;base64,<encoded_data>'."
    ),
});
export type RefineShapeInput = z.infer<typeof RefineShapeInputSchema>;

const identifiedShapes: [IdentifiedShape, ...IdentifiedShape[]] = [
  'rectangle',
  'circle',
  'square',
  'triangle',
  'line',
  'arrow',
];

const RefineShapeOutputSchema = z.object({
  identifiedShape: z
    .enum(identifiedShapes)
    .describe('The geometric shape that was identified from the drawing.'),
});
export type RefineShapeOutput = z.infer<typeof RefineShapeOutputSchema>;

// Exported function to be called from the frontend.
export async function refineShape(
  input: RefineShapeInput
): Promise<RefineShapeOutput> {
  return refineShapeFlow(input);
}

const refineShapePrompt = ai.definePrompt({
  name: 'refineShapePrompt',
  system:
    'You are an expert system that identifies hand-drawn geometric shapes from images. Your only task is to identify the shape and nothing else. You must choose one of the following shapes: rectangle, square, circle, triangle, line, arrow.',
  input: {schema: RefineShapeInputSchema},
  output: {schema: RefineShapeOutputSchema},

  prompt: `Analyze the following image and identify the geometric shape it represents.

The image contains a single, hand-drawn shape. Respond only with the identified shape name.

Image: {{media url=roughShapeDataUri}}`,
});

const refineShapeFlow = ai.defineFlow(
  {
    name: 'refineShapeFlow',
    inputSchema: RefineShapeInputSchema,
    outputSchema: RefineShapeOutputSchema,
  },
  async (input: RefineShapeInput) => {
    const {output} = await refineShapePrompt(input);

    if (!output) {
      throw new Error('The AI failed to identify a shape.');
    }

    // A simple validation to ensure we got a valid shape.
    // Zod enum parsing in the output schema should already handle this.
    if (!identifiedShapes.includes(output.identifiedShape)) {
      console.warn(`AI returned an unexpected shape: ${output.identifiedShape}. Defaulting to circle.`);
      return { identifiedShape: 'circle' };
    }
    
    return output;
  }
);