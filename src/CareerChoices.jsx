import React from 'react';
import {categories, levels} from '../supabase/functions/_shared/careers.js';

export const blankChoices = {categories:[],levels:[]};
export function CareerChoices({value, onChange}) {
  function group(key, label, options) {
    return <fieldset className="career-choices"><legend>{label}</legend>
      {options.map(option => <label key={option}><input type="checkbox" checked={value[key].includes(option)}
        onChange={({target}) => onChange({...value, [key]:target.checked ? [...value[key],option] : value[key].filter(item => item !== option)})}/>
        {option}</label>)}</fieldset>;
  }
  return <>{group('categories','Career fields',categories)}{group('levels','Experience levels',levels)}</>;
}
