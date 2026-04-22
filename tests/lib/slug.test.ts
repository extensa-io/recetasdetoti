import { describe, it, expect } from 'vitest';
import { generateSlug } from '@/lib/slug';

describe('generateSlug', () => {
  describe('Happy paths', () => {
    it('should convert basic text to lowercase snake_case', () => {
      expect(generateSlug('Chicken Soup')).toBe('chicken_soup');
      expect(generateSlug('Simple Recipe')).toBe('simple_recipe');
    });

    it('should handle single words', () => {
      expect(generateSlug('Paella')).toBe('paella');
      expect(generateSlug('Pizza')).toBe('pizza');
    });

    it('should handle multi-word phrases', () => {
      expect(generateSlug('The Best Chocolate Cake')).toBe('the_best_chocolate_cake');
      expect(generateSlug('My Grandmas Secret Recipe')).toBe('my_grandmas_secret_recipe');
    });
  });

  describe('Special characters', () => {
    it('should remove special characters', () => {
      expect(generateSlug('Chicken & Rice')).toBe('chicken_rice');
      expect(generateSlug('Mom\'s Recipe!')).toBe('moms_recipe');
      expect(generateSlug('Recipe #1')).toBe('recipe_1');
      expect(generateSlug('Recipe @ Home')).toBe('recipe_home');
      expect(generateSlug('Café Latte')).toBe('cafe_latte');
    });

    it('should handle parentheses and brackets', () => {
      expect(generateSlug('Recipe (Version 2)')).toBe('recipe_version_2');
      expect(generateSlug('Cake [Gluten Free]')).toBe('cake_gluten_free');
    });

    it('should handle commas and periods', () => {
      expect(generateSlug('Salt, Pepper, Spices')).toBe('salt_pepper_spices');
      expect(generateSlug('Recipe 1.5')).toBe('recipe_15'); // Period is removed as special char
    });
  });

  describe('Whitespace handling', () => {
    it('should trim leading and trailing spaces', () => {
      expect(generateSlug('  Recipe  ')).toBe('recipe');
      expect(generateSlug('   Chicken Soup   ')).toBe('chicken_soup');
    });

    it('should replace multiple spaces with single underscore', () => {
      expect(generateSlug('Recipe    Name')).toBe('recipe_name');
      expect(generateSlug('Too     Many     Spaces')).toBe('too_many_spaces');
    });

    it('should handle tabs and newlines as spaces', () => {
      expect(generateSlug('Recipe\tName')).toBe('recipe_name');
      expect(generateSlug('Recipe\nName')).toBe('recipe_name');
      expect(generateSlug('Recipe\r\nName')).toBe('recipe_name');
    });
  });

  describe('Hyphen handling', () => {
    it('should convert hyphens to underscores', () => {
      expect(generateSlug('Gluten-Free Recipe')).toBe('gluten_free_recipe');
      expect(generateSlug('Sugar-Free-Vegan-Cake')).toBe('sugar_free_vegan_cake');
    });

    it('should handle mix of hyphens and spaces', () => {
      expect(generateSlug('Gluten-Free Vegan Recipe')).toBe('gluten_free_vegan_recipe');
    });

    it('should not create leading/trailing underscores from hyphens', () => {
      expect(generateSlug('-Recipe-')).toBe('recipe');
      expect(generateSlug('--Recipe--')).toBe('recipe');
    });
  });

  describe('Underscore handling', () => {
    it('should preserve underscores', () => {
      expect(generateSlug('My_Recipe')).toBe('my_recipe');
      expect(generateSlug('recipe_v2')).toBe('recipe_v2');
    });

    it('should collapse multiple underscores to single', () => {
      expect(generateSlug('Recipe__Name')).toBe('recipe_name');
      expect(generateSlug('Too___Many___Underscores')).toBe('too_many_underscores');
    });

    it('should remove leading underscores', () => {
      expect(generateSlug('_Recipe')).toBe('recipe');
      expect(generateSlug('__Recipe')).toBe('recipe');
      expect(generateSlug('___Recipe')).toBe('recipe');
    });

    it('should remove trailing underscores', () => {
      expect(generateSlug('Recipe_')).toBe('recipe');
      expect(generateSlug('Recipe__')).toBe('recipe');
      expect(generateSlug('Recipe___')).toBe('recipe');
    });

    it('should remove both leading and trailing underscores', () => {
      expect(generateSlug('_Recipe_')).toBe('recipe');
      expect(generateSlug('__Recipe__')).toBe('recipe');
    });
  });

  describe('Numbers', () => {
    it('should preserve numbers', () => {
      expect(generateSlug('Recipe 123')).toBe('recipe_123');
      expect(generateSlug('Version 2.0')).toBe('version_20'); // Period is removed as special char
    });

    it('should handle numbers at start', () => {
      expect(generateSlug('3 Bean Salad')).toBe('3_bean_salad');
      expect(generateSlug('100 Layer Cake')).toBe('100_layer_cake');
    });

    it('should handle numbers at end', () => {
      expect(generateSlug('Recipe 2023')).toBe('recipe_2023');
      expect(generateSlug('Version 1')).toBe('version_1');
    });
  });

  describe('Edge cases', () => {
    it('should handle empty string', () => {
      expect(generateSlug('')).toBe('');
    });

    it('should handle string with only spaces', () => {
      expect(generateSlug('   ')).toBe('');
    });

    it('should handle string with only special characters', () => {
      expect(generateSlug('!@#$%^&*()')).toBe('');
      expect(generateSlug('-----')).toBe('');
      expect(generateSlug('___')).toBe('');
    });

    it('should handle very long strings', () => {
      const longText = 'A'.repeat(500);
      const result = generateSlug(longText);
      expect(result).toBe('a'.repeat(500));
    });

    it('should handle unicode characters', () => {
      expect(generateSlug('Receta española')).toBe('receta_espanola');
      expect(generateSlug('Crème brûlée')).toBe('creme_brulee');
      expect(generateSlug('Ñoquis')).toBe('noquis');
    });

    it('should handle mixed case consistently', () => {
      expect(generateSlug('ChIcKeN SoUp')).toBe('chicken_soup');
      expect(generateSlug('UPPERCASE RECIPE')).toBe('uppercase_recipe');
      expect(generateSlug('lowercase recipe')).toBe('lowercase_recipe');
    });
  });

  describe('Real-world recipe names', () => {
    it('should handle common recipe formats', () => {
      expect(generateSlug('Grandma\'s Famous Apple Pie')).toBe('grandmas_famous_apple_pie');
      expect(generateSlug('Easy 30-Minute Pasta')).toBe('easy_30_minute_pasta');
      expect(generateSlug('Gluten-Free Vegan Brownies')).toBe('gluten_free_vegan_brownies');
      expect(generateSlug('Traditional Italian Risotto')).toBe('traditional_italian_risotto');
    });

    it('should handle recipe names with measurements', () => {
      expect(generateSlug('10-Minute Eggs')).toBe('10_minute_eggs');
      expect(generateSlug('3-Ingredient Cookies')).toBe('3_ingredient_cookies');
    });

    it('should handle recipe names with special descriptors', () => {
      expect(generateSlug('Super-Moist Chocolate Cake')).toBe('super_moist_chocolate_cake');
      expect(generateSlug('Extra-Crispy Fried Chicken')).toBe('extra_crispy_fried_chicken');
    });
  });
});
