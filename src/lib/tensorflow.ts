
'use client';
import * as tf from '@tensorflow/tfjs';

// Global variables to hold the model and its metadata to avoid reloading them.
let model: tf.LayersModel | null = null;
let metadata: any = null;
// A promise to ensure the model loading is not initiated multiple times.
let modelLoadingPromise: Promise<void> | null = null;

// Paths to the model files in the public directory.
const modelURL = '/model/model.json';
const metadataURL = '/model/metadata.json';

/**
 * Asynchronously loads the TensorFlow.js model and its metadata.
 * It ensures that the model is loaded only once.
 * @returns {Promise<void>} A promise that resolves when the model is loaded.
 */
async function loadModel() {
  if (model) return; // Model already loaded
  if (modelLoadingPromise) return modelLoadingPromise; // Model is currently loading

  modelLoadingPromise = (async () => {
    try {
      // Load the model architecture and weights.
      model = await tf.loadLayersModel(modelURL);
      // Fetch the metadata file which contains labels and image size.
      const response = await fetch(metadataURL);
      metadata = await response.json();
      console.log('Model and metadata loaded successfully');
    } catch (e) {
      console.error('Failed to load model:', e);
      // Reset promise to allow retrying if loading failed.
      modelLoadingPromise = null;
    }
  })();
  
  return modelLoadingPromise;
}

// Start loading the model as soon as this module is imported.
loadModel();


/**
 * Predicts the shape drawn on a given canvas element using the loaded model.
 * @param {HTMLCanvasElement} canvas - The canvas element containing the drawing to predict.
 * @returns {Promise<string | null>} The name of the predicted shape, or null if prediction fails.
 */
export async function predictShape(canvas: HTMLCanvasElement): Promise<string | null> {
  // Ensure the model is loaded before proceeding.
  await loadModel();
  if (!model || !metadata) {
    console.error('Model or metadata not loaded');
    return null;
  }

  const { imageSize, labels } = metadata;
  
  // Preprocess the image to match the model's expected input format.
  // The model expects a 3-channel (RGB) image.
  const tensor = tf.browser.fromPixels(canvas) // Create a tensor from the canvas pixels
    .resizeNearestNeighbor([imageSize, imageSize]) // Resize to the model's expected size (e.g., 224x224)
    .toFloat() // Convert pixel values to floating point numbers
    .expandDims(0); // Add a batch dimension, shape becomes [1, imageSize, imageSize, 3]
    
  // Run the prediction.
  const predictions = model.predict(tensor) as tf.Tensor;
  // Get the prediction scores as a plain array.
  const scores = await predictions.data();
  // Clean up the tensors to free up memory.
  predictions.dispose();
  tensor.dispose();

  // Find the class with the highest score.
  let maxScore = 0;
  let predictedClass = '';
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] > maxScore) {
      maxScore = scores[i];
      predictedClass = labels[i];
    }
  }

  console.log(`Predicted: ${predictedClass} with score ${maxScore}`);

  // Map the prediction output from the model to our app's internal shape types.
  switch (predictedClass.toLowerCase()) {
    case 'ellipse':
      return 'circle';
    case 'rectangle':
      return 'rectangle';
    case 'triangle':
        return 'triangle';
    default:
        // Handle other shapes that have a direct 1-to-1 mapping.
        if (['square', 'line', 'arrow'].includes(predictedClass.toLowerCase())) {
            return predictedClass.toLowerCase();
        }
        return null; // Return null if the prediction is not a recognized shape.
  }
}
