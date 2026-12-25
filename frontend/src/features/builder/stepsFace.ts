import { createContext, useContext } from 'react';

/** Whether this is the page a new question is asked on, where "اعرض الجواب" leads and the save beside the name does not. */
const StepsFace = createContext(false);

export const StepsFaceProvider = StepsFace.Provider;

export const useStepsFace = () => useContext(StepsFace);
