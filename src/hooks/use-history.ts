
'use client';

import { useState, useCallback } from 'react';

/**
 * A custom hook to manage state with undo/redo functionality.
 * It tracks the history of a state value, allowing you to move back and forth in time.
 * @param initialState The initial state value.
 */
export const useHistory = <T>(initialState: T) => {
  const [index, setIndex] = useState(0);
  const [history, setHistory] = useState([initialState]);
  const [timestamps, setTimestamps] = useState([Date.now()]);

  /**
   * Sets a new state and adds it to the history.
   * This action clears any "future" states that were available for redo.
   * @param action The new state or a function that receives the current state and returns the new state.
   */
  const setState = useCallback(
    (action: T | ((prevState: T) => T)) => {
      const newState = action instanceof Function ? action(history[index]) : action;
      // Truncate the history at the current index before adding the new state.
      const newHistory = history.slice(0, index + 1);
      newHistory.push(newState);
      setHistory(newHistory);

      const newTimestamps = timestamps.slice(0, index + 1);
      newTimestamps.push(Date.now());
      setTimestamps(newTimestamps);
      
      setIndex(newHistory.length - 1);
    },
    [index, history, timestamps]
  );

  /**
   * Moves the state back to the previous entry in the history.
   */
  const undo = useCallback(() => {
    if (index > 0) {
      setIndex(prevIndex => prevIndex - 1);
    }
  }, [index]);

  /**
   * Moves the state forward to the next entry in the history (if available).
   */
  const redo = useCallback(() => {
    if (index < history.length - 1) {
      setIndex(prevIndex => prevIndex + 1);
    }
  }, [index, history.length]);

  return {
    state: history[index],
    setState,
    undo,
    redo,
    canUndo: index > 0,
    canRedo: index < history.length - 1,
    history,
    lastChangeTimestamp: timestamps[index]
  };
};

    