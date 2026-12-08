import { useState, useCallback } from 'react';

export function useForm(initialValues) {
  const [values, setValues] = useState(initialValues);
  const [isDirty, setIsDirty] = useState(false);

  const setField = useCallback((name, val) => {
    setIsDirty(true);
    setValues((prev) => ({ ...prev, [name]: val }));
  }, []);

  const reset = useCallback((nextValues) => {
    setValues(nextValues);
    setIsDirty(false);
  }, []);

  return { values, setValues, setField, isDirty, setIsDirty, reset };
}
