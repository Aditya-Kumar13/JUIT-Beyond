-- Nothing on a public profile can be hidden.
UPDATE alumni SET privacy = privacy - 'timeline';
