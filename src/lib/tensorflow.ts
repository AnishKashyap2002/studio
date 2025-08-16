
'use client';
import * as tf from '@tensorflow/tfjs';

let model: tf.LayersModel | null = null;
let metadata: any = null;

const modelURL = '/model/model.json';
const metadataURL = '/model/metadata.json';

async function loadModel() {
  if (model) return; // Model already loaded
  try {
    model = await tf.loadLayersModel(modelURL);
    const response = await fetch(metadataURL);
    metadata = await response.json();
  } catch (e) {
    console.error('Failed to load model:', e);
  }
}

export async function predictShape(canvas: HTMLCanvasElement): Promise<string | null> {
  await loadModel();
  if (!model || !metadata) {
    console.error('Model or metadata not loaded');
    return null;
  }

  const { imageSize, labels } = metadata;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  
  // Preprocess the image
  const tensor = tf.browser.fromPixels(imageData)
    .resizeNearestNeighbor([imageSize, imageSize])
    .toFloat()
    .expandDims();
    
  // The model expects a transparent background to be represented as black (0,0,0)
  // not white (255,255,255) if it was trained that way.
  // Assuming the model was trained with black background and white drawing.
  const processedTensor = tensor.mean(3, true).div(255.0);


  const predictions = model.predict(processedTensor) as tf.Tensor;
  const scores = await predictions.data();
  predictions.dispose();
  tensor.dispose();
  processedTensor.dispose();

  let maxScore = 0;
  let predictedClass = '';
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] > maxScore) {
      maxScore = scores[i];
      predictedClass = labels[i];
    }
  }

  // Map the output to our app's shape types
  switch (predictedClass.toLowerCase()) {
    case 'ellipse':
      return 'circle';
    case 'rectangle':
      return 'rectangle';
    case 'triangle':
        return 'triangle';
    default:
        // Also handle cases where the model might output other things
        if (['square', 'line', 'arrow'].includes(predictedClass.toLowerCase())) {
            return predictedClass.toLowerCase();
        }
        return null;
  }
}
