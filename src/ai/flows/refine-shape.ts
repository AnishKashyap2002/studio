'use server';
/**
 * @fileOverview A flow for refining a hand-drawn shape into a geometric one.
 * - refineShape - A function that takes a drawing and returns a recognized shape.
 * - RefineShapeInput - The input type for the refineShape function.
 * - RefineShapeOutput - The return type for the refineShape function.
 */
import {ai} from '@/ai/genkit';
import {z} from 'zod';
import {IdentifiedShape} from '@/lib/types';

const RefineShapeInputSchema = z.object({
  imageDataUri: z
    .string()
    .describe(
      "A drawing of a single shape on a transparent background, as a data URI that must include a MIME type and use Base64 encoding. Expected format: 'data:image/png;base64,<encoded_data>'."
    ),
});
export type RefineShapeInput = z.infer<typeof RefineShapeInputSchema>;

const RefineShapeOutputSchema = z.object({
    identifiedShape: z.enum([
        'rectangle',
        'circle',
        'square',
        'triangle',
        'line',
        'arrow',
    ]).describe("The identified shape from the provided list. You must choose one of these options.")
});
export type RefineShapeOutput = z.infer<typeof RefineShapeOutputSchema>;

export async function refineShape(
  input: RefineShapeInput
): Promise<RefineShapeOutput> {
  return refineSingleShapeFlow(input);
}

const refineSingleShapeFlow = ai.defineFlow(
  {
    name: 'refineSingleShapeFlow',
    inputSchema: RefineShapeInputSchema,
    outputSchema: RefineShapeOutputSchema,
  },
  async ({imageDataUri}) => {

    const { output } = await ai.generate({
        system: "You are an expert shape identifier. Your task is to analyze an image of a hand-drawn shape and classify it as one of the following types: 'rectangle', 'circle', 'square', 'triangle', 'line', or 'arrow'. You must select the best fit from only these options.",
        prompt: `Please identify the shape in the following image.
        
        Image: {{media url=imageDataUri}}
        
        Your response must be one of the following exact strings: 'rectangle', 'circle', 'square', 'triangle', 'line', 'arrow'.`,
        output: {
            schema: RefineShapeOutputSchema,
        },
        model: 'googleai/gemini-2.0-flash'
    });

    if (!output) {
      throw new Error('AI failed to generate a response.');
    }

    return output;
  }
);
