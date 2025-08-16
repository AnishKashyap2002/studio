
'use client';
import * as tf from '@tensorflow/tfjs';

let model: tf.LayersModel | null = null;
let metadata: any = null;
let modelLoadingPromise: Promise<void> | null = null;

const modelURL = '/model/model.json';
const metadataURL = '/model/metadata.json';

async function loadModel() {
  if (model) return; // Model already loaded
  if (modelLoadingPromise) return modelLoadingPromise; // Model is loading

  modelLoadingPromise = (async () => {
    try {
      model = await tf.loadLayersModel(modelURL);
      const response = await fetch(metadataURL);
      metadata = await response.json();
      console.log('Model and metadata loaded successfully');
    } catch (e) {
      console.error('Failed to load model:', e);
      // Reset promise to allow retrying
      modelLoadingPromise = null;
    }
  })();
  
  return modelLoadingPromise;
}

// Start loading the model as soon as the app loads
loadModel();


export async function predictShape(canvas: HTMLCanvasElement): Promise<string | null> {
  await loadModel();
  if (!model || !metadata) {
    console.error('Model or metadata not loaded');
    return null;
  }

  const { imageSize, labels } = metadata;
  
  // Preprocess the image
  const tensor = tf.browser.fromPixels(canvas)
    .resizeNearestNeighbor([imageSize, imageSize])
    .mean(2) // Grayscale
    .toFloat()
    .expandDims(0)
    .expandDims(-1); // Add channel dimension
    
  const predictions = model.predict(tensor) as tf.Tensor;
  const scores = await predictions.data();
  predictions.dispose();
  tensor.dispose();

  let maxScore = 0;
  let predictedClass = '';
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] > maxScore) {
      maxScore = scores[i];
      predictedClass = labels[i];
    }
  }

  console.log(`Predicted: ${predictedClass} with score ${maxScore}`);

  // Map the output to our app's shape types
  switch (predictedClass.toLowerCase()) {
    case 'ellipse':
      return 'circle';
    case 'rectangle':
      return 'rectangle';
    case 'triangle':
        return 'triangle';
    default:
        if (['square', 'line', 'arrow'].includes(predictedClass.toLowerCase())) {
            return predictedClass.toLowerCase();
        }
        return null; // Return null if prediction is not in our list
  }
}
