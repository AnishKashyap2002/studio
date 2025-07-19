'use client';
import * as tf from '@tensorflow/tfjs';

const URL = "https://teachablemachine.withgoogle.com/models/I_9b4udYq/";
const modelURL = URL + "model.json";
const metadataURL = URL + "metadata.json";

let model: tf.LayersModel | null = null;
let metadata: { labels: string[] } | null = null;

async function loadModel() {
  if (model && metadata) {
    return;
  }
  try {
    model = await tf.loadLayersModel(modelURL);
    const response = await fetch(metadataURL);
    metadata = await response.json();
  } catch (e) {
    console.error("Failed to load the model.", e);
    throw new Error("Could not load the shape recognition model. Please check the model URL and your connection.");
  }
}

export async function predictShape(image: HTMLCanvasElement): Promise<string | null> {
  await loadModel();
  if (!model || !metadata) {
    console.error("Model or metadata not loaded");
    return null;
  }

  // Pre-process the image
  const tensor = tf.browser.fromPixels(image)
    .resizeNearestNeighbor([224, 224]) // The model expects 224x224 images
    .toFloat()
    .expandDims();

  // The model was not trained with normalized inputs, so we don't normalize
  const prediction = model.predict(tensor) as tf.Tensor;
  const scores = await prediction.data();
  tf.dispose([tensor, prediction]);

  let maxScore = -1;
  let bestPredictionIndex = -1;

  for (let i = 0; i < scores.length; i++) {
    if (scores[i] > maxScore) {
      maxScore = scores[i];
      bestPredictionIndex = i;
    }
  }

  if (bestPredictionIndex > -1 && maxScore > 0.75) {
    return metadata.labels[bestPredictionIndex].toLowerCase();
  }
  
  return null;
}
