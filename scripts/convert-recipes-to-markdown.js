#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const txtDir = path.join(__dirname, '..', 'assets', 'txt');
const mdDir = path.join(__dirname, '..', 'assets', 'md');

// Helper function to parse recipe text
function parseRecipe(content, filename) {
  const lines = content.split('\n').filter(line => line.trim());
  
  // Extract title (usually first line)
  const title = lines[0] || filename.replace('.txt', '');
  
  // Initialize sections
  let ingredients = [];
  let instructions = [];
  let notes = [];
  let currentSection = 'none';
  
  // Parse content
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    
    // Skip separator lines
    if (line.match(/^[\/\-=]+$/)) continue;
    
    // Detect sections
    const lowerLine = line.toLowerCase();
    if (lowerLine.includes('ingredient') || lowerLine === 'to serve' || lowerLine === 'for the') {
      currentSection = 'ingredients';
      if (!lowerLine.includes('ingredient')) {
        ingredients.push(`### ${line}`);
      }
      continue;
    } else if (lowerLine.includes('direction') || lowerLine.includes('instruction') || lowerLine.includes('method') || lowerLine.includes('preparation')) {
      currentSection = 'instructions';
      continue;
    } else if (lowerLine.includes('note') || lowerLine.includes('tip')) {
      currentSection = 'notes';
      continue;
    } else if (lowerLine === 'to finish' || lowerLine === 'garnish') {
      ingredients.push(`### ${line}`);
      currentSection = 'ingredients';
      continue;
    }
    
    // Add content to appropriate section
    if (currentSection === 'ingredients') {
      // Format ingredient lines with bullet points if not already
      if (line.startsWith('*') || line.startsWith('-')) {
        ingredients.push(line);
      } else if (line.match(/^\d/) || line.match(/^[A-Za-z]/)) {
        ingredients.push(`- ${line}`);
      }
    } else if (currentSection === 'instructions') {
      // Keep instructions as paragraphs or numbered steps
      if (line.match(/^\d+\./)) {
        instructions.push(line);
      } else {
        instructions.push(line);
      }
    } else if (currentSection === 'notes') {
      notes.push(line);
    } else {
      // If no section detected yet, check for common patterns
      // Check for ingredient patterns (measurements, oz, ml, etc.)
      if (line.startsWith('*') || 
          line.match(/^\d+(\.\d+)?\s*(oz|ml|cup|tablespoon|teaspoon|pound|ounce|can|clove|lb|g|kg|tsp|tbsp)/i) ||
          line.match(/^\d+[-\/]\d+/) || // Fractions
          line.match(/^(few|some|pinch|dash)/i)) {
        currentSection = 'ingredients';
        if (line.startsWith('*')) {
          ingredients.push(line.replace('*', '-'));
        } else {
          ingredients.push(`- ${line}`);
        }
      } else if (line.length > 50 || line.match(/^(add|mix|combine|stir|shake|pour|drink|garnish|serve|cook|heat|preheat)/i)) {
        // Likely instructions
        currentSection = 'instructions';
        instructions.push(line);
      } else if (ingredients.length === 0 && !line.match(/^(add|mix|combine|stir|shake)/i)) {
        // Default to ingredients for short lines at the beginning
        ingredients.push(`- ${line}`);
      }
    }
  }
  
  // If instructions are in one block, split by sentences for readability
  if (instructions.length === 1 && instructions[0].length > 200) {
    const text = instructions[0];
    instructions = text.split(/(?<=[.!?])\s+/).filter(s => s.trim());
  }
  
  return {
    title,
    ingredients,
    instructions,
    notes
  };
}

// Convert recipe to markdown format
function recipeToMarkdown(recipe) {
  let markdown = `# ${recipe.title}\n\n`;
  
  // Ingredients section
  if (recipe.ingredients.length > 0) {
    markdown += `## Ingredients\n\n`;
    recipe.ingredients.forEach(item => {
      markdown += `${item}\n`;
    });
    markdown += '\n';
  }
  
  // Instructions section
  if (recipe.instructions.length > 0) {
    markdown += `## Instructions\n\n`;
    
    // If instructions are already numbered, keep them
    const hasNumbers = recipe.instructions.some(line => line.match(/^\d+\./));
    
    if (hasNumbers) {
      recipe.instructions.forEach(step => {
        markdown += `${step}\n\n`;
      });
    } else {
      // Add numbers if not present
      recipe.instructions.forEach((step, index) => {
        if (step.trim()) {
          markdown += `${index + 1}. ${step}\n\n`;
        }
      });
    }
  }
  
  // Notes section
  if (recipe.notes.length > 0) {
    markdown += `## Notes\n\n`;
    recipe.notes.forEach(note => {
      markdown += `- ${note}\n`;
    });
    markdown += '\n';
  }
  
  // Add metadata footer
  markdown += `---\n\n`;
  markdown += `*Recipe converted to markdown format*\n`;
  
  return markdown;
}

// Process all txt files
fs.readdir(txtDir, (err, files) => {
  if (err) {
    console.error('Error reading directory:', err);
    return;
  }
  
  const txtFiles = files.filter(file => file.endsWith('.txt') && !file.includes('desktop.ini'));
  console.log(`Found ${txtFiles.length} recipe files to convert`);
  
  let converted = 0;
  let errors = 0;
  
  txtFiles.forEach(file => {
    try {
      const txtPath = path.join(txtDir, file);
      const content = fs.readFileSync(txtPath, 'utf8');
      
      const recipe = parseRecipe(content, file);
      const markdown = recipeToMarkdown(recipe);
      
      const mdFilename = file.replace('.txt', '.md');
      const mdPath = path.join(mdDir, mdFilename);
      
      fs.writeFileSync(mdPath, markdown, 'utf8');
      converted++;
      console.log(`✓ Converted: ${file} → ${mdFilename}`);
    } catch (error) {
      errors++;
      console.error(`✗ Error converting ${file}:`, error.message);
    }
  });
  
  console.log(`\n=== Conversion Complete ===`);
  console.log(`Successfully converted: ${converted} files`);
  console.log(`Errors: ${errors} files`);
  console.log(`Output directory: ${mdDir}`);
});