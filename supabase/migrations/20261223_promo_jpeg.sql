alter table public.n2_promo_images drop constraint n2_promo_images_image_check,
 add constraint n2_promo_images_image_check check (length(image) between 1500 and 1500000 and
 (image like 'data:image/webp;base64,UklGR%' or image like 'data:image/jpeg;base64,/9j/%'));
