'use server';

/**
 * @fileOverview This file defines a Genkit flow for identifying a user-drawn shape.
 *
 * - refineShape - A function that takes a rough shape as input and returns the identified shape type.
 * - RefineShapeInput - The input type for the refineShape function.
 * - RefineShapeOutput - The return type for the refineShape function.
 */

import {ai} from '@/ai/genkit';
import {z} from 'genkit';

const RefineShapeInputSchema = z.object({
  roughShapeDataUri: z
    .string()
    .describe(
      "A data URI of the rough shape drawn by the user. The data URI must include a MIME type and use Base64 encoding. Expected format: 'data:<mimetype>;base64,<encoded_data>'."
    ),
});
export type RefineShapeInput = z.infer<typeof RefineShapeInputSchema>;

const RefineShapeOutputSchema = z.object({
  identifiedShape: z.enum(['circle', 'square', 'triangle', 'rectangle', 'line', 'arrow']).describe('The type of shape identified from the drawing.'),
});
export type RefineShapeOutput = z.infer<typeof RefineShapeOutputSchema>;

export async function refineShape(input: RefineShapeInput): Promise<RefineShapeOutput> {
  return refineShapeFlow(input);
}

const refineShapePrompt = ai.definePrompt({
  name: 'refineShapePrompt',
  input: {schema: RefineShapeInputSchema},
  output: {schema: RefineShapeOutputSchema},
  system: `You are an AI assistant that identifies hand-drawn shapes. Your analysis must be accurate.
You will analyze an image of a hand-drawn shape.
You MUST identify the shape from the following list: ['circle', 'square', 'triangle', 'rectangle', 'line', 'arrow'].
Return only the identified shape name.`,
  prompt: `Analyze the following user's drawing and identify the shape.

Drawing: {{media url=roughShapeDataUri}}
`,
});

const refineShapeFlow = ai.defineFlow(
  {
    name: 'refineShapeFlow',
    inputSchema: RefineShapeInputSchema,
    outputSchema: RefineShapeOutputSchema,
  },
  async input => {
    const {output} = await refineShapePrompt(input);
    return output!;
  }
);
